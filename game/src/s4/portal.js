import * as THREE from 'three';
import { tex, TIME } from './materials.js';

// S4 · 第 11 节传送门门内：凹进去的发光面（ShaderMaterial 合成）+ 内侧壁淡紫发光
// 输出 ≈ 底色 × (0.85 + 0.3 × 旋涡) + 方块 × 0.55 + 边缘 × 0.8；uGain 由流程控制（关闭态压暗呼吸、开启后涨亮）
const VS = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FS = /* glsl */`
uniform sampler2D uGrad, uSwirl, uBlocks, uEdge; uniform float uTime, uGain, uBloomK, uAspect;
uniform vec3 uEdgeCol, uBlkA, uBlkB; varying vec2 vUv;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 rot(vec2 p, float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c) * p; }
// 像素方块层：以中心为原点缓慢缩小（被吸向中心），cyc 秒一个循环，phase 错开
vec3 blocks(vec2 uv, float phase){
  float cyc = 10.0, k = fract(uTime / cyc + phase);
  float sc = mix(1.0, 0.55, k);                 // UV 放大 = 画面缩小（往中心收）
  vec2 q = (uv - 0.5) / (sc * 1.3) + 0.5; // 二轮：方块放大 1.3× q = (q - 0.5) * 0.95 + 0.5;
  if (any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0)))) return vec3(0.0);
  vec4 b = texture2D(uBlocks, q);
  vec2 cell = floor(q * 128.0);
  float r = h21(cell + floor(phase * 7.0 + floor(uTime / cyc + phase)) * 13.1);
  float tw = 0.75 + 0.25 * sin(uTime * (2.0 + 4.0 * r) + r * 40.0);   // 每块按 floor(uv*128) 随机闪
  float fade = sin(k * 3.14159265);              // 交叉淡入淡出
  vec3 col = mix(uBlkA, uBlkB, step(0.5, h21(cell * 1.7 + 3.0)));
  return col * b.r * b.a * tw * fade;
}
void main(){
  vec2 c = vUv - 0.5; c.x *= uAspect;
  float r = length(c), a = atan(c.y, c.x);
  // 旋涡：极坐标采样四方向无缝噪声；角度 0.05 圈/秒旋转，半径方向往里流
  vec2 pol = vec2(a / 6.2831853 + uTime * 0.05 + r * 0.35, r * 1.2 + uTime * 0.06);
  float sw = texture2D(uSwirl, pol).r, sw2 = texture2D(uSwirl, pol * 2.0 + 0.37).r;
  float swirl = sw * 0.65 + sw2 * 0.35;
  vec2 off = rot(vec2(0.09, 0.0), a + 1.5708) * (swirl - 0.5) * 2.0;
  vec3 base = texture2D(uGrad, vUv + off).rgb * 0.7; // 二轮：中心渐变压暗 30%，旋涡扰动 ×2
  vec3 blk = blocks(vUv, 0.0) + blocks(vUv, 0.5);
  float edge = texture2D(uEdge, vUv).a;
  vec3 col = base * (0.85 + 0.3 * swirl) + blk * 0.55 + uEdgeCol * edge * 0.8;
  col *= uGain;
  gl_FragColor = vec4(mix(col, max(col - 0.25, 0.0) * 0.7, uBloomK), 1.0);
  #include <colorspace_fragment>
}`;

export function portalInner(w, h, r) {
  const gradT = tex('portal/portal_gradient_1024.png', { srgb: true });
  const mat = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, toneMapped: false,
    uniforms: {
      uGrad: { value: gradT }, uSwirl: { value: tex('portal/portal_swirl_noise_512.png', { wrap: true }) },
      uBlocks: { value: tex('portal/portal_pixel_blocks_mask_1024.png', { srgb: false }) }, uEdge: { value: tex('portal/portal_edge_glow_1024.png', { srgb: false }) },
      uTime: TIME, uGain: { value: 1 }, uBloomK: { value: 0 }, uAspect: { value: w / h },
      uEdgeCol: { value: new THREE.Color('#C8A6FF') }, uBlkA: { value: new THREE.Color('#C9B5FF') }, uBlkB: { value: new THREE.Color('#7FB8FF') },
    },
  });
  mat.userData.bloom = true;
  // 圆角矩形面，UV 归一到 0–1
  const shape = new THREE.Shape(); const x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y); shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r); shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h); shape.lineTo(x + r, y + h); shape.quadraticCurveTo(x, y + h, x, y + h - r); shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ShapeGeometry(shape, 8), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - x) / w, (p.getY(i) - y) / h);
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = false; mesh.receiveShadow = false;
  return { mesh, mat };
}
// 内侧壁：沿门洞四周一圈，从门内面到门框正面，淡紫自发光（portal_edge_glow 的颜色）
export function portalLining(w, h, r, depth) {
  const outer = new THREE.Shape(), hole = new THREE.Path();
  const rr = (s, W, H, R) => { const x = -W / 2, y = -H / 2; s.moveTo(x + R, y); s.lineTo(x + W - R, y); s.quadraticCurveTo(x + W, y, x + W, y + R); s.lineTo(x + W, y + H - R); s.quadraticCurveTo(x + W, y + H, x + W - R, y + H); s.lineTo(x + R, y + H); s.quadraticCurveTo(x, y + H, x, y + H - R); s.lineTo(x, y + R); s.quadraticCurveTo(x, y, x + R, y); };
  rr(outer, w + 0.12, h + 0.12, r + 0.06); rr(hole, w, h, r); outer.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(outer, { depth, bevelEnabled: false, curveSegments: 8 });
  const mat = new THREE.MeshStandardMaterial({ color: '#3a3168', roughness: 0.7, emissive: '#B48CFF', emissiveIntensity: 0.35 });
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true;
  return { mesh: m, mat };
}
