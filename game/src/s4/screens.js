import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { tex, TIME } from './materials.js';
import { roundedRect } from '../room/shapes.js';

// S4 显示屏：CRT 外壳内沿斜面（bezel）→ 往里缩的微凸玻璃 → 玻璃后 5mm 的荧光层（实时合成 shader）
export const SCREEN_COLOR = { white: '#DCE3FF', blue: '#8899F3', term: '#7FB8FF' };

const PHOSPHOR_VS = /* glsl */`
#include <common>
#include <fog_pars_vertex>
varying vec2 vUv;
void main(){ vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`;
const PHOSPHOR_FS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uBase, uContent, uCursor, uMask, uScan;
uniform vec3 uColor; uniform float uInt, uTime, uSeed, uScroll, uHasCursor, uPower, uBloomK, uBaseGain;
uniform vec2 uGrid; uniform float uLines;
varying vec2 vUv;
float h1(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  vec2 uv = vUv;
  vec2 cuv = vec2(uv.x, uv.y - uTime * uScroll);                    // 代码屏：内容缓慢上滚
  vec3 col = texture2D(uBase, uv).rgb * uBaseGain;                  // 1 底色（远景下荧光底更亮一点，接近参考图的蓝屏）
  float a = texture2D(uContent, cuv).a;                             // 2 内容（只用 alpha）× 屏幕色 × 强度
  col += uColor * uInt * a;
  float px = 1.5 / 1024.0;                                          // 3 色散：alpha 左右各偏 1.5px
  float aL = texture2D(uContent, cuv - vec2(px, 0.0)).a, aR = texture2D(uContent, cuv + vec2(px, 0.0)).a;
  col += (vec3(0.651, 0.353, 0.784) * aL + vec3(0.431, 0.784, 0.902) * aR) * 0.2 * uInt * (1.0 - a * 0.5);
  if (uHasCursor > 0.5) col += uColor * uInt * texture2D(uCursor, uv).a * step(fract(uTime / 1.06), 0.5); // 光标 0.53s 闪
  vec3 m = texture2D(uMask, uv * uGrid).rgb;                        // 4 RGB 像素格 0.15
  col *= mix(vec3(1.0), m * 1.5, 0.15);
  float s = texture2D(uScan, vec2(uv.x * uGrid.x, uv.y * uLines + uTime * 1.2)).r; // 5 扫描线，随时间往下滚
  col *= mix(1.0, s, 0.35);
  vec2 d = (uv - 0.5) * 2.0; float r = clamp(length(d) / 1.4142, 0.0, 1.0); // 6 暗角：中心到四角压暗 40%
  col *= 1.0 - 0.4 * r * r;
  col *= 1.0 + 0.02 * (h1(floor(uTime * 60.0) + uSeed) * 2.0 - 1.0);  // 7 每帧 ±2% 闪烁
  col *= uPower;
  col = mix(col, max(col - 0.3, 0.0) * 0.45, uBloomK);                  // bloom 遍只取亮的字，底色不晕开
  gl_FragColor = vec4(col, 1.0);
#include <fog_fragment>
}`;

let envTex = null;
function glassEnv(renderer) {
  if (envTex || !renderer) return envTex;
  const pm = new THREE.PMREMGenerator(renderer);
  envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  return envTex;
}
let RENDERER = null;
export const setScreenRenderer = (r) => { RENDERER = r; };

// 微凸曲面：中心往外推 bulge
function bulgedPlane(w, h, bulge) {
  const g = new THREE.PlaneGeometry(w, h, 32, 24), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const u = (2 * p.getX(i)) / w, v = (2 * p.getY(i)) / h; p.setZ(i, bulge * (1 - u * u) * (1 - v * v)); }
  g.computeVertexNormals(); return g;
}

export const screens = [];
const BLOOMK = { value: 0 };
export const setScreenBloomPass = (on) => { BLOOMK.value = on ? 1 : 0; };
/**
 * CRT 正面：bezel（外框 + 往里收的斜面）+ 玻璃 + 荧光层 + 同色弱点光
 * ow/oh：斜面最深处的开口尺寸；outW/outH：外框尺寸；front：外壳正面 z；返回 Group（局部坐标与外壳一致）
 */
export function crtFront({ outW, outH, ow, oh, rOut = 0.1, front, content, color = SCREEN_COLOR.white, intensity = 1.8, scroll = 0, cursor = false, seed = 1, bezelMat, light = 1.5, lightDist = 3.2, slope = 0.04 }) {
  const g = new THREE.Group();
  // bezel：外轮廓 + 开口（前口比最深处大 2×slope，ExtrudeGeometry 的倒角把开口往里收成斜面）
  const bt = 0.035, dep = 0.02;
  const s = roundedRect(outW, outH, rOut);
  s.holes.push(new THREE.Path(roundedRect(ow + 2 * slope, oh + 2 * slope, Math.min(0.08, rOut)).getPoints(16)));
  const bg = new THREE.ExtrudeGeometry(s, { depth: dep, bevelEnabled: true, bevelThickness: bt, bevelSize: slope, bevelSegments: 3, curveSegments: 10 });
  const bezel = new THREE.Mesh(bg, bezelMat); bezel.position.z = front + 0.01; bezel.castShadow = bezel.receiveShadow = true; g.add(bezel);
  // 玻璃（边缘在外壳正面前 1.2cm，中心再凸 3cm；比外框前沿缩进 2.3–5.3cm）
  const gw = ow + 0.012, gh = oh + 0.012, bulge = 0.03, gz = front + 0.012;
  const geo = bulgedPlane(gw, gh, bulge);
  const ph = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uBase: { value: null }, uContent: { value: null }, uCursor: { value: null }, uMask: { value: null }, uScan: { value: null },
      uColor: { value: new THREE.Color(color) }, uInt: { value: intensity }, uTime: { value: 0 }, uSeed: { value: seed },
      uScroll: { value: scroll }, uBaseGain: { value: 2.0 }, uHasCursor: { value: cursor ? 1 : 0 }, uPower: { value: 1 },
      uGrid: { value: new THREE.Vector2(1024 / 12, 768 / 12) }, uLines: { value: 768 / 8 },
    }]),
    vertexShader: PHOSPHOR_VS, fragmentShader: PHOSPHOR_FS, fog: true,
  });
  // UniformsUtils.merge 会克隆贴图引用 → 合并后再赋值
  Object.assign(ph.uniforms.uBase, { value: tex('screen/screen_phosphor_base.png', { srgb: true }) });
  Object.assign(ph.uniforms.uContent, { value: tex(`screen/${content}_content.png`, { srgb: true, wrap: scroll > 0 }) });
  Object.assign(ph.uniforms.uCursor, { value: tex('screen/screen_terminal_cursor.png', { srgb: true }) });
  Object.assign(ph.uniforms.uMask, { value: tex('screen/crt_rgb_mask_tile_6.png', { srgb: true, wrap: true }) });
  Object.assign(ph.uniforms.uScan, { value: tex('screen/crt_scanline_tile_4.png', { wrap: true }) });
  ph.uniforms.uTime = TIME; ph.uniforms.uBloomK = BLOOMK;
  ph.userData.bloom = true;
  const phos = new THREE.Mesh(geo, ph); phos.position.z = gz - 0.005; g.add(phos);
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#05060c', transparent: true, opacity: 0.15, roughness: 0.12, specularIntensity: 0.6, roughnessMap: tex('screen/screen_glass_roughness.png'),
    clearcoat: 1, clearcoatRoughness: 0.08, envMap: glassEnv(RENDERER), envMapIntensity: 0.3, depthWrite: false,
  });
  // 去掉点光源在玻璃上的直射高光（404 屏上的橙/白小亮点就是它们），只保留环境贴图的柔和反射
  glass.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>',
    '#include <lights_fragment_end>\n reflectedLight.directSpecular = vec3(0.0);\n#ifdef USE_CLEARCOAT\n clearcoatSpecularDirect = vec3(0.0);\n#endif'); };
  glass.customProgramCacheKey = () => 'glass-nodirect';
  const gl = new THREE.Mesh(geo, glass); gl.position.z = gz; gl.renderOrder = 2; g.add(gl);
  const refl = new THREE.MeshBasicMaterial({ map: tex('screen/screen_glass_reflection.png', { srgb: true }), transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
  const rf = new THREE.Mesh(geo, refl); rf.position.z = gz + 0.001; rf.renderOrder = 3; g.add(rf);
  // 同色弱点光：照到外壳内沿、桌面和地面
  if (light > 0 && new URLSearchParams(location.search).get('scrdbg') !== '2') { const l = new THREE.PointLight(color, light, lightDist, 2); l.position.set(0, -oh * 0.35, front + 0.9); g.add(l); }
  const dbg = new URLSearchParams(location.search).get('scrdbg'); // 调试：0 无玻璃 1 无反射层 2 无灯
  if (dbg === '0') { gl.visible = rf.visible = false; } if (dbg === '1') rf.visible = false;
  screens.push(ph);
  return g;
}
