import * as THREE from 'three';

// S4 材质工具：贴图加载（分层：albedo/emissive = sRGB，normal/roughness = 线性）、
// 统一做旧（grime_edge_mask：albedo 压暗 10–20%，roughness +0.1）、无 UV 物件的三平面投影、
// 程序化微凹凸（石头）、风吹摆动（布条）。贴图只来自 public/tex（= art/reference/序章初始房间/贴图分层 的拷贝）。
const BASE = import.meta.env.BASE_URL + 'tex/';
const bmLoader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
const cache = new Map();
export function tex(path, { srgb = false, wrap = false, repeat = null, offset = null, nearest = false } = {}) {
  const key = [path, srgb, wrap, repeat, offset, nearest].join('|');
  if (cache.has(key)) return cache.get(key);
  // 用 fetch + createImageBitmap 加载（无头 Chrome 里 <img> 加载这些贴图会报错，fetch 正常）
  const t = new THREE.Texture(); t.flipY = false;
  const go = (n) => bmLoader.load(BASE + path, (bm) => { t.image = bm; t.needsUpdate = true; }, undefined,
    (e) => { if (n < 12) setTimeout(() => go(n + 1), 150 * (n + 1)); else console.error('tex fail', path, String(e)); }); // 无头截图时首批请求偶发失败 → 重试
  go(0);
  t.userData.path = path;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(...repeat);
  if (offset) t.offset.set(...offset);
  if (nearest) { t.magFilter = THREE.NearestFilter; }
  cache.set(key, t); return t;
}
// 一组 PBR 分层贴图
export function pbr(name, o = {}) {
  const m = {
    map: tex(`${name}_albedo.png`, { srgb: true, ...o }),
    normalMap: tex(`${name}_normal.png`, o),
    roughnessMap: tex(`${name}_roughness.png`, o),
  };
  return m;
}

export const TIME = { value: 0 };
export const tickMaterials = (t) => { TIME.value = t; };
const GRIME = () => tex('common/grime_edge_mask_1024.png', { wrap: true });

// 调色板颜色适度降饱和（S4：饱和度保持中等）
export function pal(hex, desat = 0.3, light = 0) {
  const c = new THREE.Color(hex), hsl = {}; c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s * (1 - desat), Math.min(1, Math.max(0, hsl.l + light)));
  return c;
}

const NOISE_GLSL = /* glsl */`
float gHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(gHash(i), gHash(i + vec3(1,0,0)), f.x), mix(gHash(i + vec3(0,1,0)), gHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(gHash(i + vec3(0,0,1)), gHash(i + vec3(1,0,1)), f.x), mix(gHash(i + vec3(0,1,1)), gHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float gFbm(vec3 p){ return gNoise(p) * 0.55 + gNoise(p * 2.07) * 0.28 + gNoise(p * 4.13) * 0.17; }
`;

/**
 * 给 MeshStandard/Physical 材质加做旧。
 * mode 'uv'：贴图物件，用自身 UV 采样遮罩（遮罩本身就是边缘脏、中心干净）
 * mode 'tri'：无 UV 的石头/金属，用世界坐标三平面投影
 * opt: amount(压暗) rough(粗糙度增量) scale(三平面密度) noise(程序化色斑) bump(程序化凹凸强度) bumpScale wind{amp,period}
 */
export function weather(m, opt = {}) {
  const o = { mode: 'tri', amount: 0.15, rough: 0.1, scale: 0.18, noise: 0.0, noiseScale: 1.6, bump: 0.0, bumpScale: 3.0, wind: null, dim: null, moss: 0, gCut: 0, ...opt };
  const uniforms = {
    uGrime: { value: GRIME() }, uGAmt: { value: o.amount }, uGRough: { value: o.rough }, uGScale: { value: o.scale },
    uGNoise: { value: o.noise }, uGNScale: { value: o.noiseScale }, uGBump: { value: o.bump }, uGBScale: { value: o.bumpScale },
    uDim: { value: o.dim ? new THREE.Vector4(o.dim.x, o.dim.z, o.dim.r0, o.dim.r1) : new THREE.Vector4(0, 0, 0, 1) }, uDimK: { value: o.dim ? o.dim.k : 0 },
    uMossMask: { value: o.moss ? tex('moss/moss_blend_mask_1024.png', { wrap: true }) : null }, uMossN: { value: o.moss ? tex('moss/moss_patch_1_normal.png', { wrap: true }) : null },
    uMossAmt: { value: o.moss }, uMossCol: { value: new THREE.Color('#667462').multiplyScalar(1.3) }, // 二轮：石顶苔藓提亮 30%
    uGCut: { value: o.gCut },
    uTime: TIME, uWindAmp: { value: o.wind ? o.wind.amp : 0 }, uWindPer: { value: o.wind ? o.wind.period : 3.5 },
  };
  m.userData.weather = o;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vGPos; varying vec3 vGNrm; varying vec2 vGUv; varying vec3 vGBox; varying vec3 vGLN; uniform float uTime, uWindAmp, uWindPer;
${o.mode === 'box' ? 'attribute vec3 aBox;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${o.wind ? 'transformed.z += uWindAmp * sin(6.2831853 * uTime / uWindPer + position.x * 1.7) * (1.0 - uv.y) + uWindAmp * 0.4 * sin(6.2831853 * uTime / (uWindPer * 0.61) + position.x * 3.1) * (1.0 - uv.y);' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 gp = vec4(transformed, 1.0); vec3 gn = objectNormal;
#ifdef USE_INSTANCING
  gp = instanceMatrix * gp; gn = mat3(instanceMatrix) * gn;
#endif
  vGPos = (modelMatrix * gp).xyz; vGNrm = normalize(mat3(modelMatrix) * gn); vGUv = uv; vGLN = objectNormal;
  ${o.mode === 'box' ? 'vGBox = aBox;' : 'vGBox = vec3(0.5);'} }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vGPos; varying vec3 vGNrm; varying vec2 vGUv; varying vec3 vGBox; varying vec3 vGLN;
uniform vec4 uDim; uniform float uDimK, uGCut;
#ifdef G_MOSS
uniform sampler2D uMossMask, uMossN; uniform float uMossAmt; uniform vec3 uMossCol;
#endif
uniform sampler2D uGrime; uniform float uGAmt, uGRough, uGScale, uGNoise, uGNScale, uGBump, uGBScale;
${NOISE_GLSL}
float gTri(vec3 p, vec3 n){ vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-4);
  return texture2D(uGrime, p.zy * uGScale).r * w.x + texture2D(uGrime, p.xz * uGScale).r * w.y + texture2D(uGrime, p.xy * uGScale).r * w.z; }
// 盒投影：物体自身包围盒归一化坐标（0–1），遮罩的“边缘脏”正好落在每块石头/每个物件的边缘
float gBoxM(vec3 b, vec3 n){ vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-4);
  return texture2D(uGrime, b.zy).r * w.x + texture2D(uGrime, b.xz).r * w.y + texture2D(uGrime, b.xy).r * w.z; }`)
      .replace('void main() {', `void main() {
  float gM = ${o.mode === 'uv' ? 'texture2D(uGrime, vGUv).r' : o.mode === 'box' ? 'gBoxM(vGBox, vGLN)' : 'gTri(vGPos, vGNrm)'};
  gM = max(gM - uGCut, 0.0) / (1.0 - uGCut); // 二轮：地砖上的细碎斑点去掉一半（只留较深的）
  float gN = gFbm(vGPos * uGNScale);
  float mW = 0.0;
#ifdef G_MOSS
  // 第 10 节：石头里混苔藓 = 朝上 × 遮罩（世界 XZ，1 张/2m）× 凹处（做旧遮罩的边缘脏处多一点）
  { float mUp = smoothstep(0.6, 0.85, normalize(vGNrm).y);
    float mMk = smoothstep(0.55, 0.75, texture2D(uMossMask, vGPos.xz * 0.5, 2.0).r * 1.1); // mip 偏移 2：遮罩的细碎噪点合成成团块
    mW = clamp(mUp * mMk * (0.85 + 0.6 * gM) * uMossAmt, 0.0, 1.0); }
#endif`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  diffuseColor.rgb *= (1.0 - uGAmt * gM) * (1.0 + uGNoise * (gN - 0.5) * 2.0);
  diffuseColor.rgb *= 1.0 - uDimK * (1.0 - smoothstep(uDim.z, uDim.w, distance(vGPos.xz, uDim.xy))); // 平台中心压暗（全息环附近不过曝）
#ifdef G_MOSS
  diffuseColor.rgb = mix(diffuseColor.rgb, uMossCol * (0.8 + 0.4 * gN), mW);
#endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = clamp(roughnessFactor + uGRough * gM, 0.0, 1.0);
  roughnessFactor = mix(roughnessFactor, 0.9, mW);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  float gFade = 1.0 - smoothstep(6.0, 16.0, length(vViewPosition)); // 远景关掉微凹凸，避免闪烁噪点
  if (uGBump * gFade > 0.0) { // 程序化微凹凸（无 UV 的石头）：高度 = fbm + 做旧遮罩
    float hgt = gFbm(vGPos * uGBScale) + 0.35 * gM;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    vec2 dh = vec2(dFdx(hgt), dFdy(hgt)) * uGBump * gFade;
    normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
  }
#ifdef G_MOSS
  if (mW > 0.005) { // 苔藓法线：moss_patch_1_normal 平铺，normalScale 0.6（朝上的面，按世界空间叠加后转回视空间）
    vec3 mn = texture2D(uMossN, vGPos.xz * 1.3).xyz * 2.0 - 1.0;
    vec3 nv = normalize((viewMatrix * vec4(normalize(vec3(mn.x * 0.6, 1.0, -mn.y * 0.6)), 0.0)).xyz);
    normal = normalize(mix(normal, nv, mW));
  }
#endif`);
    if (o.moss) sh.fragmentShader = '#define G_MOSS\n' + sh.fragmentShader;
  };
  m.customProgramCacheKey = () => `w-${o.mode}-${o.bump > 0}-${!!o.wind}-${o.moss > 0}`;
  if (o.moss) m.flatShading = false;
  m.userData.boxProj = o.mode === 'box';
  return m;
}

// 基础材质：调色板颜色（降饱和）+ 三平面做旧 + 可选色斑/凹凸
export function surface(hex, o = {}) {
  const { desat = 0.3, light = 0, rough = 0.85, metal = 0, side, ...w } = o;
  const m = new THREE.MeshStandardMaterial({ color: pal(hex, desat, light), roughness: rough, metalness: metal, ...(side ? { side } : {}) });
  return weather(m, { mode: 'box', ...w });
}

// 贴图物件材质：分层 PBR + UV 做旧
export function layered(name, o = {}) {
  const { texOpt = {}, color = '#ffffff', rough = 1, metal = 0, normalScale = 1, w = {}, ...rest } = o;
  const t = pbr(name, texOpt);
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...t, normalScale: new THREE.Vector2(normalScale, normalScale), ...rest });
  return weather(m, { mode: 'uv', amount: 0.15, rough: 0.1, ...w });
}

// 接触阴影贴花：柔和的径向暗斑（物件接地处）
let aoTex = null;
export function contactShadow(rx, rz, strength = 0.55) {
  if (!aoTex) {
    const n = 64, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n * 2 - 1, v = (y + 0.5) / n * 2 - 1, r = Math.sqrt(u * u + v * v);
      const a = Math.max(0, 1 - r); d.set([0, 0, 0, Math.round(255 * a * a * (3 - 2 * a))], (y * n + x) * 4);
    }
    aoTex = new THREE.DataTexture(d, n, n); aoTex.needsUpdate = true; aoTex.magFilter = THREE.LinearFilter;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), new THREE.MeshBasicMaterial({ color: '#000', map: aoTex, transparent: true, opacity: strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2; m.renderOrder = 1; m.userData.decal = true;
  return m;
}

// 盒投影坐标：每个几何体按自身包围盒归一化写进 aBox（S3 的石头合并顶点后没有 UV）
export function addBoxCoords(root) {
  const done = new Set();
  root.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.material.userData.boxProj || done.has(o.geometry)) return;
    const g = o.geometry; done.add(g); g.computeBoundingBox();
    const b = g.boundingBox, sz = b.getSize(new THREE.Vector3()).max(new THREE.Vector3(1e-3, 1e-3, 1e-3)), p = g.attributes.position;
    const a = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { a[i * 3] = (p.getX(i) - b.min.x) / sz.x; a[i * 3 + 1] = (p.getY(i) - b.min.y) / sz.y; a[i * 3 + 2] = (p.getZ(i) - b.min.z) / sz.z; }
    g.setAttribute('aBox', new THREE.BufferAttribute(a, 3));
  });
}
