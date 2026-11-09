import * as THREE from 'three';
import { mat, glow, box, rng } from './helpers.js';
import { L } from './layout.js';
import { crtFront, SCREEN_COLOR } from '../s4/screens.js';
import { arrowSign, codeCube, brokenCard, warningBanner, note, titleStrip } from '../s4/props.js';
import { contactShadow, surface, addBoxCoords } from '../s4/materials.js';
import { crackStrips, wallPatches, basePatches, vines } from '../s4/moss.js';
import { portalInner, portalLining } from '../s4/portal.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import PALJ from '../../../art/reference/序章初始房间/palette_初始房间.json';
import { stone, rbox, rubble, mesh, smooth, displace, roundedPoly, roundedRect, extrude, frame, tube, tubePts, cyl, sphere, torus, browserWindow, clipPoly } from './shapes.js';

// 初始房间模型（S3 造型：高面数风格化；颜色/贴图留给 S4）
// 坐标：x 向右，z 朝镜头，原点 = 平台中心。角度约定：theta=0 在正后方(-z)，向右(+x)为正。
const P = (r, deg, y = 0) => { const t = THREE.MathUtils.degToRad(deg); return new THREE.Vector3(Math.sin(t) * r, y, -Math.cos(t) * r); };
const faceCenter = (obj) => { obj.rotation.y = Math.atan2(-obj.position.x, -obj.position.z); return obj; };

// 吊舱：layout 里 y=10 在画面外，S2/S3 下放并前移
export const POD = { y: 7.4, z: -7.0 };
// 调色板（美术 palette）
// 前景碎片在镜头空间的位置（离镜头 depth 米，x/y 为半宽/半高的比例）
export const FG = { depth: 14, x: 0.93, y: 0.95 };
export const PAL = {
  bg_deep: '#2A263D', stone_mid: '#826F9F', void: '#1E1A2B',
  lamp_core: '#FFF3D6', lamp_glow: '#F2B865', screen_blue: '#8899F3', term_cyan: '#7FE0F0',
  portal_bright: '#B48CFF', portal_deep: '#4E429D', holo_cyan: '#7FB8FF',
};
const plight = (color, intensity, distance, x, y, z, shadow = false) => {
  const l = new THREE.PointLight(color, intensity, distance, 2); l.position.set(x, y, z);
  if (shadow) { l.castShadow = true; l.shadow.mapSize.set(1024, 1024); l.shadow.bias = -0.002; }
  return l;
};

export function buildBlockout(camera = null) {
  const g = new THREE.Group();
  const r = rng(11);
  const G = (v, o) => mat(new THREE.Color(v, v, v).convertSRGBToLinear(), { flatShading: false, ...o });
  // S4 基础材质：palette_初始房间.json 取色（降饱和到中等），三平面做旧（grime_edge_mask）+ 程序化色斑/微凹凸，见 s4/materials.js
  const STONE = { noise: 0.07, noiseScale: 1.1, bump: 0.09, bumpScale: 2.2, amount: 0.18 };
  // 平台中心（全息环 L.holo 附近）地面反照率压暗 ~20%，往外 4.6m 渐回原值 → 中心不过曝、石纹和屏幕光更跳
const DIM = { x: L.holo.x, z: L.holo.z, r0: 1.8, r1: 5.5, k: 0.64 }; // 二轮：中心再压 ~12%
// 二轮：地砖底色回到中灰紫 #8178A9（参考图），做旧斑点密度减半（遮罩减去 0.08 再归一，浅斑点去掉）
const FLOOR = { ...STONE, gCut: 0.08, dim: DIM, moss: 1 };
const mFloor = surface('#8178A9', { desat: 0, light: 0, ...FLOOR }), mFloorB = surface('#7A72A2', { desat: 0, light: 0, ...FLOOR });
  const mWall = surface(PALJ.stone_light, { desat: 0.62, light: 0.1, ...STONE, moss: 1 }), mWallB = surface(PALJ.stone_mid, { desat: 0.6, light: 0.13, ...STONE, moss: 1 });
  const mRim = surface(PALJ.stone_mid, { desat: 0.6, light: 0.06, ...STONE, moss: 0.9 }), mRock = surface(PALJ.stone_dark, { desat: 0.5, light: 0.05, ...STONE, moss: 0.9 });
  const mUnder = surface(PALJ.bg_deep, { desat: 0.3, light: 0.0, ...STONE, bump: 0.05 });
  const METAL = { noise: 0.05, noiseScale: 4.0, amount: 0.18 };
  const mMetal = surface(PALJ.stone_dark, { desat: 0.62, light: 0.12, rough: 0.5, metal: 0.35, ...METAL });
  const mMetalD = surface(PALJ.stone_dark, { desat: 0.62, light: -0.02, rough: 0.45, metal: 0.35, ...METAL });
  const mDark = surface(PALJ.cable, { desat: 0.3, light: 0.02, rough: 0.5, metal: 0.2, ...METAL });
  const mPaper = surface(PALJ.window_frame, { desat: 0.3, light: 0.06, rough: 0.9, amount: 0.12, scale: 1.2, noise: 0.05, noiseScale: 9 });
  const mCard = surface(PALJ.lamp_glow, { desat: 0.62, light: -0.2, rough: 0.92, amount: 0.15, noise: 0.04, noiseScale: 5 }); // 纸箱：暗淡的牛皮纸色
  const mTape = surface(PALJ.warn_yellow, { desat: 0.55, light: -0.06, rough: 0.6, amount: 0.1, scale: 1.2 });
  const mWood = surface(PALJ.char_hair, { desat: 0.3, light: 0.14, rough: 0.75, amount: 0.15, noise: 0.08, noiseScale: 5, bump: 0.02, bumpScale: 4 });
  const mCone = surface(PALJ.cone_pink, { desat: 0.25, light: 0.0, rough: 0.55, amount: 0.15, scale: 0.8, noise: 0.05 });
  const mLight = surface(PALJ.window_frame, { desat: 0.35, light: -0.02, rough: 0.7, amount: 0.15, scale: 0.5, noise: 0.08, noiseScale: 3 });
  const mCable = surface(PALJ.cable, { desat: 0.2, light: 0.0, rough: 0.45, amount: 0.1, scale: 0.8 });
  // 旧白模材质（只给角色/墨团用，S6 前不动）
  const LG = (v) => mat(new THREE.Color(v, v, v).convertSRGBToLinear());
  const g3 = LG(0.42), g4 = LG(0.3), g5 = LG(0.75), gc = LG(0.16);

  const R = L.R;
  const eScreen = glow(PAL.screen_blue, 0.42), eTerm = glow(PAL.term_cyan, 0.45), eLamp = glow(PAL.lamp_core, 1.4);
  const ePortal = glow(PAL.portal_bright, 0.48), ePortalHi = glow(PAL.portal_bright, 0.8);
  const ePortalDeep = glow(PAL.portal_deep, 1.0), eHolo = glow(PAL.holo_cyan, 0.6);
  const dots = [glow('#E86A6A', 0.55), glow('#F2C14E', 0.55), glow('#6FCF7A', 0.55)];
  const eLedG = glow('#6FCF7A', 0.8), eLedA = glow(PAL.lamp_glow, 0.9);
  const S = 1.15; // 角色占位（S6 前不动）
  const SP = 1.4; // S3：参考图里道具相对平台明显偏大，大件统一放大
  const SM = 1.3;  // 小件（</> 方块、断图牌、锥桶）原本未缩放，相对放大

  // ───────────── 1 平台：石板地面（Voronoi） ─────────────
  // 底衬：石板缝里露出的暗色
  const under = cyl(R + 0.2, R + 0.2, 0.3, mUnder, 0, -0.5, 0, 96); // 顶面 -0.35，低于任何石板 under.castShadow = false; g.add(under);
  const seeds = [];
  for (let k = 0; k < 6000 && seeds.length < 60; k++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * (R - 0.4);
    const p = new THREE.Vector2(Math.cos(a) * d, Math.sin(a) * d);
    if (seeds.every((q) => q.distanceTo(p) > 2.75)) seeds.push(p);
  }
  // 光环下方放一块大平板
  seeds.push(new THREE.Vector2(L.holo.x, L.holo.z));
  for (let i = seeds.length - 2; i >= 0; i--) if (seeds[i].distanceTo(seeds[seeds.length - 1]) < 2.6) seeds.splice(i, 1);
  const circle = []; for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; circle.push(new THREE.Vector2(Math.cos(a) * (R - 0.15), Math.sin(a) * (R - 0.15))); }
  const GAP = 0.2;
  const holoSeed = seeds.length - 1;
  const cells = seeds.map((s, i) => {
    let poly = circle.map((p) => p.clone());
    for (let j = 0; j < seeds.length && poly.length > 2; j++) {
      if (i === j) continue;
      const n = seeds[j].clone().sub(s), len = n.length();
      poly = clipPoly(poly, n, n.dot(s.clone().add(seeds[j]).multiplyScalar(0.5)) - (GAP / 2) * len);
    }
    return poly;
  });
  const slabs = []; // S4 苔藓地缝条贴合用
  const slab = (poly, m, tilt = 1, lift = 0) => {
    poly = poly.filter((p, k) => p.distanceTo(poly[(k + 1) % poly.length]) > 0.06); // 去掉裁剪产生的重合点（否则圆角为 NaN，整块石板消失）
    if (poly.length < 3) return new THREE.Group();
    const c = poly.reduce((a, p) => a.add(p), new THREE.Vector2()).multiplyScalar(1 / poly.length);
    const loc = poly.map((p) => new THREE.Vector2(p.x - c.x, -(p.y - c.y)));
    const o = extrude(roundedPoly(loc, 0.28), 0.14, 0.05, m);
    o.geometry.rotateX(-Math.PI / 2);
    displace(o.geometry, 0.05, 0.8, r() * 50, new THREE.Vector3(0, -3, 0));
    o.position.set(c.x, -0.2 + (r() - 0.5) * 0.08 * tilt + lift, c.y);
    o.rotation.set((r() - 0.5) * 0.05 * tilt, 0, (r() - 0.5) * 0.05 * tilt);
    o.castShadow = o.receiveShadow = true; slabs.push(o); return o;
  };
  const missing = new Set(); let cracked = 0; const CRACKS = 6;
  cells.forEach((poly, i) => {
    if (poly.length < 3) return;
    const c = poly.reduce((a, p) => a.add(p.clone()), new THREE.Vector2()).multiplyScalar(1 / poly.length);
    const edge = c.length() > R - 3;
    if (i !== holoSeed && edge && missing.size < 2 && r() < 0.18 && c.y > -2) { missing.add(i); // 缺一块：只剩几片碎石
      for (let k = 0; k < 5; k++) g.add(rubble(0.15 + r() * 0.2, mRock, c.x + (r() - 0.5) * 1.6, -0.15, c.y + (r() - 0.5) * 1.6, r() * 10));
      return; }
    const m = r() < 0.5 ? mFloor : mFloorB;
    if (i !== holoSeed && cracked < CRACKS && r() < 0.3) { // 裂开的石板：沿随机直线劈成两半
      cracked++;
      const a = r() * Math.PI, n = new THREE.Vector2(Math.cos(a), Math.sin(a)), d = n.dot(c);
      const A = clipPoly(poly, n, d - 0.05), B = clipPoly(poly, n.clone().negate(), -d - 0.05);
      if (A.length > 2) g.add(slab(A, m, 1.2)); if (B.length > 2) g.add(slab(B, m, 1.2, -0.02));
      return;
    }
    g.add(slab(poly, m, i === holoSeed ? 0 : 1));
  });
  // 地面碎石
  for (let k = 0; k < 46; k++) {
    const a = r() * 360, d = k < 30 ? R - 1.6 + r() * 1.3 : 2 + r() * 6;
    const p = P(d, a); g.add(rubble(0.08 + r() * (k < 30 ? 0.22 : 0.1), r() < 0.5 ? mFloorB : mWallB, p.x, 0.02, p.z, r() * 10));
  }

  // ───────────── 3 平台外沿 + 底座 ─────────────
  for (let i = 0, n = 54; i < n; i++) { // 地面外缘一圈矮石沿
    const a = (i / n) * 360 + (r() - 0.5) * 2, p = P(R + 0.2, a, -0.08);
    const b = stone(1.2 + r() * 0.2, 0.5 + r() * 0.15, 1.0, mRim, p.x, p.y, p.z, 0.1, r() * 30); b.rotation.y = -THREE.MathUtils.degToRad(a) + (r() - 0.5) * 0.1; g.add(b);
  }
  for (let row = 0; row < 3; row++) { // 外侧叠砌石块
    const n = 44 - row * 3, rad = R + 0.45 - row * 0.25, y = -0.7 - row * 0.72;
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) * 0.5) / n) * 360, p = P(rad, a, y + (r() - 0.5) * 0.08);
      const b = stone(2 * Math.PI * rad / n * 1.02, 0.72, 1.3, row === 2 ? mRock : mRim, p.x, p.y, p.z, 0.14, r() * 30);
      b.rotation.y = -THREE.MathUtils.degToRad(a) + (r() - 0.5) * 0.06; g.add(b);
    }
  }
  // 底部岩体：几层不规则锥台 + 钟乳状碎块
  const layers = [[R - 0.3, R - 1.4, 1.4, -2.9], [R - 1.4, R - 3.6, 1.6, -4.3], [R - 3.6, 3.0, 2.2, -6.1]];
  layers.forEach(([rt, rb, h, y], k) => {
    let geo = smooth(new THREE.CylinderGeometry(rt, rb, h, 72, 8));
    displace(geo, 0.9 + k * 0.3, 0.45, 7 + k * 3, new THREE.Vector3(0, y + 4, 0));
    const o = mesh(geo, k ? mUnder : mRock, 0, y, 0, false); g.add(o);
  });
  for (let k = 0; k < 26; k++) {
    const a = r() * Math.PI * 2, d = 2.5 + r() * (R - 3), len = 1 + r() * 2.6;
    const y = -2.5 - (1 - d / R) * 3.5 - len / 2;
    let geo = smooth(new THREE.ConeGeometry(0.35 + r() * 0.5, len, 24, 5)); geo.rotateX(Math.PI);
    displace(geo, 0.25, 1.2, k * 3.7);
    g.add(mesh(geo, mUnder, Math.cos(a) * d, y, Math.sin(a) * d, false));
  }

  // ───────────── 2 残墙环（圆角石砖叠砌） ─────────────
  const wallTops = [], wallBases = [], baseStones = [];
  for (let a = -110; a <= 110; a += 5.5) {
    if (a > 41 && a < 79) continue; // 传送门（放大后开口加宽）
    const k = Math.abs(a) / 110;
    if (k > 0.55 && r() < 0.3) continue; // 两侧断开
    const t = Math.min(1, Math.max(0, (k - 0.38) / 0.62)); // 两侧前端逐渐变低、断开
    const h = (3.4 + r() * 1.1) * (Math.abs(a) < 45 ? 1.15 : 1) * (t > 0 ? THREE.MathUtils.lerp(1, 0.1, Math.pow(t, 0.7)) * (0.55 + r() * 0.55) : 1);
    if (h < 0.35) continue;
    let y = 0, course = 0;
    while (y < h - 0.15) {
      const top = y + 1.4 >= h;
      const bh = Math.min(0.65 + r() * 0.55, h - y + 0.05);
      const off = (course % 2) * 1.8 + (r() - 0.5) * 1.5;
      const p = P(R + 0.6 + (r() - 0.5) * 0.25, a + off);
      const w = (top ? 1.0 + r() * 0.9 : 1.6 + r() * 0.6) * (k > 0.6 ? 0.9 : 1);
      const b = stone(w, bh, 1.1 + r() * 0.35, r() < 0.3 ? mWallB : mWall, p.x, y + bh / 2, p.z, top ? 0.26 : 0.16, r() * 40, 0.13);
      b.rotation.y = -THREE.MathUtils.degToRad(a) + (r() - 0.5) * 0.14;
      if (top) b.rotation.z = (r() - 0.5) * 0.25; // 断口歪斜
      if (top) wallTops.push(b); // S4 苔藓团块/垂藤
      if (course === 0) wallBases.push(b); // 二轮：墙脚小团块
      g.add(b); y += bh; course++;
    }
  }
  // 两侧断墙前的落石
  for (const side of [-1, 1]) for (let k = 0; k < 9; k++) {
    const a = side * (75 + r() * 45), p = P(R - 0.6 - r() * 1.6, a);
    const o = k < 3 ? stone(0.6 + r() * 0.5, 0.4 + r() * 0.3, 0.6 + r() * 0.4, mWallB, p.x, 0.2, p.z, 0.15, r() * 40) : rubble(0.15 + r() * 0.25, mWallB, p.x, 0.05, p.z, r() * 10);
    if (k < 3) { baseStones.push(o); o.userData.coll = 'fallenStone'; } g.add(o); // 大落石参与碰撞（验收 #13）
  }
  // 嵌在墙上的浏览器窗口石块
  for (const [a, y] of [[-62, 3.1], [-24, 3.6], [28, 3.5]]) {
    const w = browserWindow(2.0, 1.3, 0.5, mLight, mWallB, mWall, dots, { strip: titleStrip });
    w.scale.setScalar(1.3); w.position.copy(P(R, a, y)); faceCenter(w); g.add(w);
  }

  // ───────────── 7 吊舱 + 粗线缆 ─────────────
  const pod = new THREE.Group();
  const dome = mesh(smooth(new THREE.SphereGeometry(1.7, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2)), mMetal, 0, 0.55, 0); dome.scale.y = 0.55; pod.add(dome);
  pod.add(cyl(1.75, 2.05, 0.35, mMetalD, 0, 0.42, 0, 64));
  pod.add(torus(2.08, 0.09, mMetal, 0, 0.24, 0));
  pod.add(cyl(2.2, 2.2, 0.5, mMetal, 0, 0, 0, 64));
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; const pnl = rbox(0.62, 0.36, 0.1, i % 4 ? mMetalD : mDark, Math.sin(a) * 2.22, 0, Math.cos(a) * 2.22, 0.04, 2); pnl.rotation.y = a; pod.add(pnl); }
  pod.add(torus(2.22, 0.1, mMetalD, 0, -0.27, 0));
  pod.add(cyl(2.15, 1.85, 0.22, mMetalD, 0, -0.38, 0, 64));
  pod.add(torus(1.75, 0.1, mMetal, 0, -0.45, 0));
  const ringGlow = mesh(new THREE.TorusGeometry(1.62, 0.1, 16, 96), glow(PAL.lamp_glow, 1.6), 0, -0.52, 0, false); ringGlow.rotation.x = Math.PI / 2; pod.add(ringGlow);
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const lp = rbox(0.42, 0.06, 0.2, glow(PAL.lamp_core, 1.3), Math.sin(a) * 1.95, -0.5, Math.cos(a) * 1.95, 0.03, 2); lp.rotation.y = a; pod.add(lp); }
  pod.add(cyl(1.3, 1.0, 0.25, mMetalD, 0, -0.62, 0, 64));
  pod.add(torus(1.0, 0.06, mMetal, 0, -0.75, 0));
  const podLens = mesh(new THREE.CircleGeometry(0.95, 64), glow(PAL.lamp_core, 1.0), 0, -0.76, 0, false); podLens.rotation.x = Math.PI / 2; pod.add(podLens);
  pod.add(cyl(0.12, 0.12, 1.2, mMetalD, 0, 1.3, 0, 24));
  pod.scale.setScalar(1.4); pod.position.set(L.pod.x, POD.y, POD.z); g.add(pod);
  // 吊舱主光：暖色聚光朝下打平台中心 + 吊舱下沿暖色点光
  const spot = new THREE.SpotLight(PAL.lamp_core, 62, 40, 0.6, 0.85, 1.6);
  spot.position.set(L.pod.x, POD.y - 1.2, POD.z); spot.target.position.set(-0.3, 0, 0.8);
  spot.castShadow = false; // 吊舱在角色身后，投影会拉得很长；短阴影交给前上方的主光
  g.add(spot, spot.target);
  g.add(plight(PAL.lamp_glow, 10, 10, L.pod.x, POD.y - 1.6, POD.z));
  // 线缆：大多从吊舱后半圈垂到后墙顶上方（墙后成串下垂的环），少数拉向两侧高处，不挡显示器和传送门
  const wallTop = (ang) => P(R + 1.2, ang, 4.6 + r() * 0.8);
  for (let i = 0; i < 12; i++) {
    const a0 = Math.PI * 1.05 + (i / 11) * Math.PI * 0.9; // 吊舱背面
    const from = new THREE.Vector3(L.pod.x + Math.cos(a0) * 2.9, POD.y + 0.2 + (r() - 0.5) * 0.4, POD.z + Math.sin(a0) * 2.4);
    const ang = -36 + (i / 11) * 72 + (r() - 0.5) * 6;
    g.add(tube(from, wallTop(ang), 1.0 + r() * 1.4, 0.08 + r() * 0.07, mCable, 96));
  }
  for (const [ang, sag] of []) { // 两侧长线会横穿显示器/传送门，S3 去掉 // 两侧：贴着高处甩过去
    const from = new THREE.Vector3(L.pod.x + Math.sign(ang) * 2.8, POD.y + 0.5, POD.z - 0.8);
    const to = P(R + 1.6, ang, 4.2 + r() * 0.8);
    g.add(tube(from, to, sag, 0.09 + r() * 0.04, mCable, 96));
  }
  for (let i = 0; i < 4; i++) { // 墙后下垂的环（只在后墙段）
    const a1 = -30 + i * 17, a2 = a1 + 9 + r() * 5;
    const A = P(R + 1.0, a1, 5.0 + r() * 0.5), B = P(R + 1.0, a2, 5.0 + r() * 0.5);
    g.add(tube(A, B, 1.2 + r() * 0.8, 0.07 + r() * 0.04, mCable, 64));
  }

  // ───────────── 5 显示器墙 ─────────────
  const mw = new THREE.Group();
  const crt = (w, h, d, x, y, z, ry = 0, scr = null, stand = false) => {
    const m = new THREE.Group();
    const fz = d * 0.2 + d * 0.275;
    m.add(rbox(w, h, d * 0.55, mMetal, 0, 0, d * 0.2, Math.min(w, h) * 0.16, 4));
    m.add(rbox(w * 0.74, h * 0.72, d * 0.5, mMetalD, 0, -h * 0.04, -d * 0.2, Math.min(w, h) * 0.2, 4));
    m.add(rbox(w * 0.42, h * 0.42, d * 0.2, mMetalD, 0, -h * 0.06, -d * 0.5, 0.06, 3));
    // S4：外壳内沿斜面 + 缩进的微凸玻璃 + 玻璃后的荧光层（实时合成），见 s4/screens.js
    const t = Math.min(w, h) * 0.11;
    const front = crtFront({ outW: w * 0.9, outH: h * 0.88, ow: w * 0.9 - 2 * t, oh: h * 0.88 - 2 * t, rOut: Math.min(w, h) * 0.12, front: fz, bezelMat: mMetalD, ...scr });
    front.position.y = h * 0.02; m.add(front);
    for (let i = 0; i < 2; i++) { const kn = cyl(0.04, 0.04, 0.05, mDark, w * 0.36 - i * 0.12, -h * 0.43, fz + 0.09, 24); kn.rotation.x = Math.PI / 2; m.add(kn); }
    for (let i = 0; i < 4; i++) m.add(rbox(0.02, h * 0.3, d * 0.3, mDark, w / 2 + 0.005, 0, -d * 0.05 + (i - 1.5) * 0.08 * d, 0.008, 1));
    if (stand) { m.add(cyl(0.08, 0.1, 0.2, mMetalD, 0, -h / 2 - 0.1, 0, 24)); m.add(rbox(w * 0.5, 0.06, d * 0.5, mMetalD, 0, -h / 2 - 0.21, 0, 0.025, 2)); }
    m.position.set(x, y, z); m.rotation.y = ry; mw.add(m);
  };
  // 台座：带抽屉的柜子
  mw.add(rbox(3.2, 1.2, 1.6, mMetalD, 0, 0.6, -0.2, 0.1, 4));
  for (let i = 0; i < 2; i++) { mw.add(rbox(1.3, 0.42, 0.05, mMetal, -0.75 + i * 1.5, 0.75, 0.6, 0.04, 2)); mw.add(rbox(0.4, 0.06, 0.06, mDark, -0.75 + i * 1.5, 0.75, 0.66, 0.02, 2)); }
  crt(2.0, 1.6, 1.5, 0, 2.0, 0, 0, { content: 'screen_404', color: SCREEN_COLOR.white, intensity: 1.8, seed: 1, light: 2.5 });          // 主屏 404
  crt(1.1, 0.9, 1.0, 1.55, 2.55, 0.1, -0.2, { content: 'screen_window_x', color: SCREEN_COLOR.white, intensity: 1.7, seed: 2 }, true); // 窗口 X
  crt(1.0, 0.85, 0.9, -1.35, 0.6, 0.7, 0.25, { content: 'screen_sad_face', color: SCREEN_COLOR.blue, intensity: 2.2, seed: 3 });     // 哭脸
  crt(1.0, 0.8, 0.8, 1.2, 1.6, 0.4, -0.2, { content: 'screen_code_lines', color: SCREEN_COLOR.blue, intensity: 2.2, scroll: 0.025, seed: 4 }, true); // 代码行（上滚）
  crt(0.9, 0.75, 0.8, 0.4, 0.4, 1.0, -0.1, { content: 'screen_terminal', color: SCREEN_COLOR.term, intensity: 2.0, cursor: true, seed: 5 }); // 终端（光标闪）
  // 主机箱
  const pc = new THREE.Group();
  pc.add(rbox(0.6, 1.1, 0.9, mMetal, 0, 0, 0, 0.07, 4));
  for (let i = 0; i < 7; i++) pc.add(rbox(0.42, 0.035, 0.03, mDark, 0, -0.42 + i * 0.07, 0.455, 0.012, 1));
  pc.add(rbox(0.44, 0.12, 0.04, mMetalD, 0, 0.36, 0.455, 0.02, 2)); pc.add(rbox(0.44, 0.12, 0.04, mMetalD, 0, 0.2, 0.455, 0.02, 2));
  pc.add(sphere(0.03, eLedG, 0.18, 0.06, 0.46));
  pc.position.set(-1.9, 0.55, 0.1); mw.add(pc);
  // 键盘：底板 + 键帽阵列
  const kb = new THREE.Group();
  kb.add(rbox(1.25, 0.08, 0.46, mMetalD, 0, 0.04, 0, 0.03, 3));
  const keyGeo = smooth(new THREE.BoxGeometry(0.068, 0.04, 0.068, 2, 1, 2)); const keys = new THREE.InstancedMesh(keyGeo, mMetal, 14 * 4);
  const dm = new THREE.Object3D(); let ki = 0;
  for (let row = 0; row < 4; row++) for (let col = 0; col < 14; col++) { dm.position.set(-0.55 + col * 0.0846, 0.1, -0.15 + row * 0.1); dm.updateMatrix(); keys.setMatrixAt(ki++, dm.matrix); }
  keys.castShadow = keys.receiveShadow = true; kb.add(keys); kb.rotation.x = 0.06; kb.position.set(-0.2, 0, 1.9); mw.add(kb);
  // 线缆
  mw.add(tubePts([new THREE.Vector3(0, 1.6, -0.7), new THREE.Vector3(-0.6, 0.5, -1.2), new THREE.Vector3(-1.2, 0.05, -0.4), new THREE.Vector3(-1.9, 0.05, 0.6)], 0.04, mCable));
  mw.add(tubePts([new THREE.Vector3(1.5, 2.2, -0.4), new THREE.Vector3(2.0, 1.0, -0.8), new THREE.Vector3(2.2, 0.05, 0.2), new THREE.Vector3(1.2, 0.05, 1.6)], 0.035, mCable));
  mw.add(tubePts([new THREE.Vector3(-1.9, 1.0, -0.3), new THREE.Vector3(-2.4, 0.05, 0.4), new THREE.Vector3(-2.0, 0.05, 1.8), new THREE.Vector3(-0.8, 0.05, 2.1)], 0.03, mCable));
  mw.add(plight(PAL.screen_blue, 45, 11, 0, 1.2, 3.4, false)); // 屏幕冷光打前方地面
  mw.add(plight(PAL.screen_blue, 6, 6, 0.8, 0.8, 2.2));
  { const ao = contactShadow(2.0, 1.15, 0.55); ao.position.set(0, 0.03, -0.15); mw.add(ao); // S4 接触阴影
  }
  mw.position.set(L.monitorWall.x, 0, L.monitorWall.z); faceCenter(mw); mw.scale.setScalar(SP); g.add(mw);

  // ───────────── 8 纸箱 / 打印机 ─────────────
  const bp = new THREE.Group();
  const carton = (w, h, d, x, y, z, ry) => {
    const c = new THREE.Group();
    c.add(rbox(w, h, d, mCard, 0, 0, 0, 0.035, 3));
    c.add(rbox(w + 0.01, 0.012, 0.16, mTape, 0, h / 2, 0, 0.005, 1));
    c.add(rbox(0.16, h * 0.45, 0.012, mTape, 0, h * 0.28, d / 2, 0.005, 1));
    c.add(rbox(w * 0.98, 0.01, 0.01, mMetalD, 0, h / 2 + 0.002, 0, 0.004, 1));
    c.position.set(x, y, z); c.rotation.y = ry; bp.add(c);
  };
  carton(0.9, 0.55, 0.75, 0, 0.275, 0, 0.05);
  carton(0.8, 0.7, 0.8, -0.3, 0.35, 0.9, -0.15);
  carton(0.6, 0.5, 0.6, -0.25, 0.95, 0.85, 0.2);
  const pr = new THREE.Group();
  pr.add(rbox(0.78, 0.34, 0.6, mLight, 0, 0.17, 0, 0.08, 4));
  pr.add(rbox(0.7, 0.06, 0.5, mMetal, 0, 0.36, -0.02, 0.025, 2));
  pr.add(rbox(0.5, 0.02, 0.06, mDark, 0, 0.2, 0.3, 0.01, 1));
  const paper = rbox(0.42, 0.01, 0.5, mPaper, 0, 0.5, -0.32, 0.003, 1); paper.rotation.x = -1.0; pr.add(paper);
  const paperOut = rbox(0.42, 0.01, 0.34, mPaper, 0, 0.16, 0.42, 0.003, 1); paperOut.rotation.x = 0.25; pr.add(paperOut);
  pr.add(sphere(0.025, eLedG, 0.3, 0.3, 0.3));
  pr.position.set(0, 0.55, 0); bp.add(pr);
  { const ao = contactShadow(0.85, 1.15, 0.5); ao.position.set(-0.15, 0.03, 0.45); bp.add(ao); // S4 接触阴影
  }
  bp.position.set(L.boxesPrinter.x, 0, L.boxesPrinter.z); faceCenter(bp); bp.scale.setScalar(SP); g.add(bp);

  // ───────────── 8 落地灯 ×2：灯柱 + 灯泡 + 护笼 ─────────────
  for (const p of [L.lampA, L.lampB]) {
    const l = new THREE.Group();
    l.add(cyl(0.2, 0.24, 0.07, mMetalD, 0, 0.035, 0, 32));
    l.add(cyl(0.045, 0.055, 0.5, mMetalD, 0, 0.3, 0, 24));
    l.add(cyl(0.16, 0.12, 0.08, mMetal, 0, 0.55, 0, 32));
    l.add(sphere(0.19, eLamp, 0, 0.76, 0));
    for (const y of [0.62, 0.82]) l.add(torus(0.23, 0.014, mDark, 0, y, 0));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; l.add(cyl(0.012, 0.012, 0.36, mDark, Math.sin(a) * 0.23, 0.77, Math.cos(a) * 0.23, 8)); }
    const cap = mesh(smooth(new THREE.SphereGeometry(0.24, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2)), mMetal, 0, 0.94, 0); cap.scale.y = 0.45; l.add(cap);
    l.add(plight(PAL.lamp_glow, p === L.lampA ? 14 : 4, p === L.lampA ? 11 : 6, 0, 1.0, 0));
    { const ao = contactShadow(0.38, 0.38, 0.5); ao.position.set(0, 0.03, 0); l.add(ao); // S4 接触阴影
  }
    l.position.set(p.x, 0, p.z); l.scale.setScalar(SP); g.add(l);
  }

  // ───────────── 8 置物架：书 + 杂物 ─────────────
  const sh = new THREE.Group();
  for (let i = 0; i < 4; i++) sh.add(rbox(1.8, 0.08, 0.7, mWood, 0, 0.3 + i * 0.6, 0, 0.03, 2)); // S4：木隔板
  for (const x of [-0.86, 0.86]) for (const z of [-0.3, 0.3]) sh.add(rbox(0.07, 2.25, 0.07, mMetalD, x, 1.12, z, 0.025, 2));
  for (let i = 0; i < 3; i++) {
    let x = -0.78; const y0 = 0.34 + i * 0.6;
    while (x < (i === 1 ? 0.1 : 0.7)) {
      const bw = 0.07 + r() * 0.07, bh = 0.3 + r() * 0.18, lean = r() < 0.15 ? 0.35 : 0;
      const b = rbox(bw, bh, 0.4 + r() * 0.12, r() < 0.5 ? mCard : (r() < 0.5 ? mLight : mMetal), x + bw / 2 + lean * 0.12, y0 + bh / 2, 0, 0.015, 2); b.rotation.z = -lean; sh.add(b);
      x += bw + 0.012 + lean * 0.25;
    }
  }
  sh.add(rbox(0.5, 0.38, 0.4, mCard, 0.45, 0.34 + 0.6 + 0.19, 0, 0.03, 2));
  sh.add(cyl(0.1, 0.1, 0.22, mLight, 0.75, 0.34 + 1.2 + 0.11, 0.05, 24));
  sh.add(sphere(0.1, mMetal, 0.55, 0.34 + 1.8 + 0.1, 0.05));
  sh.add(rbox(0.36, 0.26, 0.3, mMetal, -0.4, 0.34 + 1.8 + 0.13, 0, 0.04, 2));
  { const ao = contactShadow(1.1, 0.5, 0.5); ao.position.set(0, 0.03, 0); sh.add(ao); // S4 接触阴影
  }
  sh.position.set(L.shelf.x, 0, L.shelf.z); faceCenter(sh); sh.scale.setScalar(SP); g.add(sh);

  // ───────────── 5 终端机柜 + 顶灯 + 便签 ─────────────
  const tm = new THREE.Group();
  tm.add(rbox(1.6, 2.6, 1.2, mMetal, 0, 1.3, 0, 0.14, 4));
  tm.add(rbox(1.72, 0.14, 1.32, mMetalD, 0, 2.62, 0, 0.06, 3));
  tm.add(rbox(1.72, 0.14, 1.32, mMetalD, 0, 0.07, 0, 0.06, 3));
  const tsf = crtFront({ outW: 1.2, outH: 0.85, ow: 0.96, oh: 0.61, rOut: 0.1, front: 0.6, bezelMat: mMetalD, content: 'screen_terminal', color: SCREEN_COLOR.term, intensity: 2.0, cursor: true, seed: 6, light: 1.5 });
  tsf.position.y = 1.9; tm.add(tsf);
  for (let i = 0; i < 5; i++) { const bt = cyl(0.055, 0.055, 0.06, i === 1 ? eLedG : i === 3 ? eLedA : mDark, -0.44 + i * 0.22, 1.3, 0.62, 24); bt.rotation.x = Math.PI / 2; tm.add(bt); }
  for (let i = 0; i < 6; i++) tm.add(rbox(1.0, 0.045, 0.04, mDark, 0, 0.45 + i * 0.1, 0.6, 0.015, 1));
  tm.add(rbox(0.5, 0.25, 0.04, mMetalD, 0.35, 1.0, 0.61, 0.03, 2));
  for (const sx of [-1, 1]) tm.add(cyl(0.05, 0.05, 2.2, mMetalD, sx * 0.83, 1.3, -0.3, 24));
  // 顶灯：底座 + 灯泡 + 护笼
  tm.add(cyl(0.26, 0.3, 0.12, mMetalD, 0, 2.75, 0, 32));
  const bulb = mesh(new THREE.CapsuleGeometry(0.17, 0.22, 12, 32), eLamp, 0, 3.07, 0, false); tm.add(bulb);
  for (const y of [2.88, 3.07, 3.26]) tm.add(torus(0.24, 0.016, mDark, 0, y, 0));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; tm.add(cyl(0.013, 0.013, 0.48, mDark, Math.sin(a) * 0.24, 3.07, Math.cos(a) * 0.24, 8)); }
  tm.add(cyl(0.2, 0.27, 0.1, mMetal, 0, 3.35, 0, 32));
  tm.add(cyl(0.02, 0.02, 0.5, mDark, 0.15, 3.6, 0, 8));
  tm.add(plight(PAL.term_cyan, 5, 5, 0, 1.9, 1.3));
  tm.add(plight(PAL.lamp_glow, 5, 5, 0, 3.1, 0.6));
  { const ao = contactShadow(1.1, 0.85, 0.55); ao.position.set(0, 0.03, 0); tm.add(ao); // S4 接触阴影
  }
  tm.position.set(L.terminal.x, 0, L.terminal.z); faceCenter(tm); tm.scale.setScalar(SP); g.add(tm);
  // S4 便签：贴在机柜右侧面（离表面 2mm），各自转 −8°～8°；机柜多转一点让右侧面对着镜头（参考图里能看到侧面便签）
  [[1, 2.06, 0.28, 0.10], [2, 1.8, 0.0, -0.13], [3, 1.53, 0.25, 0.05]].forEach(([n, y, z, rz]) => {
    const nt = note(n, 0.27, rz); const w = new THREE.Group(); w.add(nt); w.position.set(0.8, y, z); w.rotation.y = Math.PI / 2; tm.add(w);
  });
  tm.rotation.y += L.terminal.rotY_extra_rad; // layout.json：-0.32
  // 便签补光：很弱的暖色聚光，从右前方斜打侧面，并投出便签的影子（只这一盏开阴影，贴图 512）
  { const fill = new THREE.SpotLight('#FFD2A8', 3.6, 4, 0.6, 0.7, 2); fill.position.set(1.22, 2.95, 1.05); fill.target.position.set(0.8, 1.78, 0.15); // 掠射角约 70°，便签和卷角的影子能拉开
    fill.castShadow = true; fill.shadow.mapSize.set(512, 512); fill.shadow.bias = -0.0004; fill.shadow.normalBias = 0.004; fill.shadow.camera.near = 0.2; fill.shadow.camera.far = 4;
    tm.add(fill, fill.target); }

  // ───────────── 6 传送门：浏览器窗口石框 + 台阶 ─────────────
  const pt = new THREE.Group();
  const pw = 2.6, ph = 3.4;
  const pf = frame(pw + 1.0, ph + 0.9, 0.5, 0.9, 0.4, mWall, 0.1); pf.geometry = smooth(pf.geometry); displace(pf.geometry, 0.1, 0.9, 3); pf.position.set(0, ph / 2 + 0.05, 0); pt.add(pf);
  const bar = stone(pw + 1.2, 0.62, 1.05, mLight, 0, ph + 0.75, 0, 0.06, 5, 0.3); pt.add(bar);
  { const st = titleStrip(pw + 0.7, 0.42); st.position.set(0, ph + 0.75, 0.545); pt.add(st); } // S4：门框顶栏条（嵌进石条）
  // S4 第 11 节：门内面比门框正面往里凹 0.175m（世界尺寸；组缩放 SP）+ 内侧壁淡紫发光 + 旋涡 ShaderMaterial
  pf.geometry.computeBoundingBox();
  const pFront = pf.geometry.boundingBox.max.z - 0.1 + 0.0, pIn = 0.55 - 0.175 / SP; // 门框平整正面在 z=0.45+倒角0.1（噪声位移不计）
  const holeW = pw, holeH = ph + 0.9 - 1.0, holeR = 0.1;
  const inner = portalInner(holeW + 0.04, holeH + 0.04, holeR + 0.02); inner.mesh.position.set(0, ph / 2 + 0.05, pIn); pt.add(inner.mesh);
  const lining = portalLining(holeW - 0.05, holeH - 0.05, holeR, 0.55 - pIn - 0.02); lining.mesh.position.set(0, ph / 2 + 0.05, pIn - 0.01); pt.add(lining.mesh);
  // 门前 RectAreaLight（#B48CFF，与门洞同大，朝外），照台阶和门前地面
  RectAreaLightUniformsLib.init();
  const rect = new THREE.RectAreaLight('#B48CFF', 2.2, holeW * SP, holeH * SP); rect.position.set(0, ph / 2 + 0.05, 0.6); rect.rotation.y = Math.PI; pt.add(rect);
  const pixels = [];
  for (let i = 0; i < 12; i++) { const s = 0.12 + r() * 0.22; const q = rbox(s, s, 0.04, r() < 0.5 ? ePortalHi : ePortalDeep, (r() - 0.5) * pw * 0.85, 0.4 + r() * ph * 0.85, pIn + 0.05 + r() * 0.05, 0.02, 1); q.castShadow = false; q.visible = false; q.userData.home = q.position.clone(); pt.add(q); pixels.push(q); } // 开门后才飞出
  // 二轮：门前台阶上方缓慢漂浮的小发光方块（两种门态都有，开门后变亮）
  const floatMat = glow('#C9B5FF', 0.9), floaters = [];
  [[-1.0, 0.95, 1.05, 0.13], [-0.35, 1.45, 1.6, 0.1], [0.3, 0.8, 1.35, 0.15], [0.95, 1.25, 1.0, 0.11], [0.6, 1.7, 1.9, 0.09]].forEach(([x, y, z, sz]) => {
    const q = rbox(sz, sz, sz, floatMat, x, y, z, sz * 0.15, 1); q.castShadow = false; q.userData.home = q.position.clone(); pt.add(q); floaters.push(q); });
  const portalLight = plight(PAL.portal_bright, 40, 11, 0, 1.4, 1.4, false); pt.add(portalLight);
  pt.add(plight(PAL.portal_deep, 12, 8, 0, 2.4, 0.4));
  // 传送门开启用：内面 hit 区 + 引用
  const portalHit = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), new THREE.MeshBasicMaterial({ visible: false })); portalHit.position.set(0, ph / 2 + 0.05, 0.1); pt.add(portalHit);
  g.userData.portal = { group: pt, mats: [ePortal, ePortalHi, ePortalDeep], base: [ePortal.color.clone(), ePortalHi.color.clone(), ePortalDeep.color.clone()], pixels, light: portalLight, hit: portalHit, w: pw, h: ph, inner: inner.mat, lining: lining.mat, rect, floaters, floatMat, floatBase: floatMat.color.clone() };
  for (let i = 0; i < 3; i++) pt.add(stone(pw + 0.5 - i * 0.15, 0.2 * (3 - i), 0.5, i % 2 ? mWallB : mWall, 0, 0.1 * (3 - i) - 0.05, 0.68 + i * 0.46, 0.09, 20 + i, 0.25));
  for (let k = 0; k < 7; k++) pt.add(rubble(0.1 + r() * 0.2, mWallB, (r() - 0.5) * 4.5, 0.05, 1.0 + r() * 1.6, r() * 10));
  { const ps = stone(0.7, 0.5, 0.6, mWallB, pw / 2 + 0.9, 0.25, 0.8, 0.15, 33); pt.add(ps); baseStones.push(ps); }
  pt.position.set(L.portal.x, 0, L.portal.z); pt.rotation.y = -0.45; // 参考图里门更正对镜头
  pt.scale.setScalar(SP); g.add(pt);

  // ───────────── 8 箭头路牌（S4：贴图牌板 + SVG 挤出箭头，见 s4/props.js） ─────────────
  const as = arrowSign({ poleMat: mMetalD, metalMat: mMetal });
  as.position.set(L.arrowSign.x, 0, L.arrowSign.z); as.rotation.y = -0.5; as.scale.setScalar(1.4); g.add(as);

  // ───────────── 8 </> 方块（S4：每面凹 1cm + 凹槽发光层 + 内部弱光） ─────────────
  const cc = codeCube(1.3);
  cc.position.set(L.codeCube.x, 0.65 * SM, L.codeCube.z); cc.rotation.y = -0.6; cc.scale.setScalar(SM); g.add(cc);

  // ───────────── 8 断图窗口牌（S4：倒角板斜靠 15°，底边陷进地缝 1.5cm） ─────────────
  {
    const card = brokenCard({ edgeMat: mLight }), lean = THREE.MathUtils.degToRad(15);
    const bcg = new THREE.Group(); bcg.add(card.group);
    card.group.rotation.x = -lean;
    card.group.position.set(0, (card.H / 2) * Math.cos(lean) + (card.T / 2) * Math.sin(lean) - 0.015, 0);
    const ao = contactShadow(card.W * 0.55, 0.22, 0.6); ao.position.set(0, 0.012, -0.05); bcg.add(ao);
    const ao2 = contactShadow(card.W * 0.6, card.H * 0.32, 0.35); ao2.position.set(0, 0.011, -card.H * 0.3); bcg.add(ao2); // 板背后的投影区
    bcg.position.set(L.brokenCard.x, 0, L.brokenCard.z); bcg.rotation.set(0, -0.7, 0.0); bcg.scale.setScalar(SM); g.add(bcg);
  }

  // ───────────── 8 锥桶 ─────────────
  const cg = new THREE.Group();
  const prof = [[0, 0], [0.42, 0], [0.4, 0.06], [0.075, 1.12], [0.05, 1.17], [0, 1.18]].map(([x, y]) => new THREE.Vector2(x, y));
  cg.add(mesh(new THREE.LatheGeometry(new THREE.SplineCurve(prof.reverse()).getPoints(40), 48), mCone, 0, 0.08, 0));
  cg.add(cyl(0.24, 0.29, 0.2, mPaper, 0, 0.62, 0, 48));
  cg.add(cyl(0.14, 0.17, 0.12, mPaper, 0, 0.92, 0, 48));
  cg.add(rbox(0.85, 0.08, 0.85, mCone, 0, 0.04, 0, 0.03, 3));
  { const ao = contactShadow(0.6, 0.6, 0.5); ao.position.set(0, 0.03, 0); cg.add(ao); // S4 接触阴影
  }
  cg.position.set(L.cone.x, 0, L.cone.z); cg.scale.setScalar(SM); g.add(cg);

  // ───────────── 8 前景围栏 + 警示牌 ─────────────
  const posts = [];
  for (let a = 118; a <= 242; a += 12.4) {
    const p = P(R + 0.4, a);
    g.add(cyl(0.13, 0.15, 2.1, mMetalD, p.x, 1.05 + 0.15, p.z, 32));
    g.add(cyl(0.2, 0.24, 0.15, mMetalD, p.x, 0.2, p.z, 32));
    g.add(sphere(0.16, mMetal, p.x, 2.3, p.z));
    g.add(torus(0.15, 0.03, mMetal, p.x, 2.0, p.z)); g.add(torus(0.15, 0.03, mMetal, p.x, 1.1, p.z));
    posts.push(p.setY(2.0));
  }
  for (let i = 0; i < posts.length - 1; i++) {
    g.add(tube(posts[i], posts[i + 1], 0.5, 0.055, mCable, 48));
    g.add(tube(posts[i].clone().setY(1.1), posts[i + 1].clone().setY(1.1), 0.35, 0.05, mCable, 48));
  }
  // 警示布条挂在离 warnSign 最近的两根柱子之间（S4：扣眼挂在上绳上，两个金属环穿过绳子）
  let wi = 0, best = 1e9; posts.forEach((p, i) => { if (i < posts.length - 1) { const d = p.clone().lerp(posts[i + 1], 0.5).setY(0).distanceTo(new THREE.Vector3(L.warnSign.x, 0, L.warnSign.z)); if (d < best) { best = d; wi = i; } } });
  {
    const A = posts[wi], B = posts[wi + 1], len = A.distanceTo(B);
    const W = len * 0.8, H = W * 0.75;
    const { mesh: bn, eyes } = warningBanner(W, H);
    // 上绳：tube(A, B, sag=0.5) 是二次贝塞尔，控制点下移 0.5 → y(t) = 2.0 - t(1-t)
    const te = 0.5 + eyes[1].x / len, ye = 2.0 - te * (1 - te);
    const grp = new THREE.Group();
    grp.position.copy(A.clone().lerp(B, 0.5)).setY(ye - eyes[1].y);
    grp.rotation.y = Math.atan2(B.x - A.x, B.z - A.z) + Math.PI / 2; // 布条正面朝外（朝镜头）
    bn.position.z = 0.1; grp.add(bn);
    for (const e of eyes) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.01, 10, 32), mMetal);
      ring.rotation.y = Math.PI / 2; ring.position.set(e.x, e.y, 0.04); ring.castShadow = true; grp.add(ring);
    }
    g.add(grp);
  }

  // 8 地面光环（两层虚线圆环 + 中间符号占位）
  const hm = eHolo;
  g.add(plight(PAL.holo_cyan, 2.5, 4, L.holo.x, 0.5, L.holo.z));
  for (const [r0, r1] of [[L.holo.r - 0.15, L.holo.r], [L.holo.r - 0.55, L.holo.r - 0.45]]) {
    for (let s = 0; s < 10; s++) {
      const seg = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 32, 1, s * Math.PI / 5 + 0.08, Math.PI / 5 - 0.22), hm);
      seg.rotation.x = -Math.PI / 2; seg.position.set(L.holo.x, 0.08, L.holo.z); g.add(seg);
    }
  }
  g.add(box(1.0, 0.02, 0.5, hm, L.holo.x + 0.4, 0.08, L.holo.z + 0.75));
  g.add(box(0.7, 0.02, 0.5, hm, L.holo.x - 0.6, 0.08, L.holo.z - 0.6));

  // 9 角色 / 10 残留 AI：改由 main.js 里的 hero.js / residualAI.js 生成（创建形象流程）

  // 8 漂浮窗口碎片（远处 + 前景角落）
  const far = [[-15, 6, -10], [-17, 2, 2], [16, 7, -9], [17, 1, 3], [-9, 11, -16], [10, 12, -15]];
  for (const [x, y, z] of far) {
    const w = browserWindow(1.6 + r(), 1.0 + r() * 0.6, 0.14, mWallB, mRock, mWall, dots, { strip: titleStrip });
    w.position.set(x, y, z); w.rotation.set((r() - 0.5) * 0.6, (r() - 0.5) * 1.2, (r() - 0.5) * 0.4); g.add(w);
  }
  // 前景两块大窗口碎片：按镜头空间摆到画面左下 / 右下角，部分出画
  if (camera) {
    camera.updateMatrixWorld();
    for (const [sx, rz] of [[-1, 0.12], [1, -0.1]]) {
      const w = browserWindow(2.3, 1.45, 0.16, mLight, mWallB, mWall, dots, { strip: titleStrip });
      const d = FG.depth, hh = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d, hw = hh * camera.aspect;
      w.position.copy(camera.localToWorld(new THREE.Vector3(sx * hw * FG.x, -hh * FG.y, -d)));
      w.quaternion.copy(camera.quaternion);
      w.rotateY(-sx * 0.35); w.rotateZ(rz); w.rotateX(-0.15);
      w.traverse((o) => { o.castShadow = false; }); // 前景碎片不投影（否则在地上投出一块黑楔）
      g.add(w);
    }
  }
  // ───────────── S4 第 10 节苔藓：地缝条 / 墙顶团块 / 垂藤 ─────────────
  g.updateMatrixWorld(true);
  { const mr = rng(404);
    crackStrips(g, cells, slabs, { rnd: mr, count: 14, R, avoid: [[L.holo.x, L.holo.z, 2.6], [L.portal.x, L.portal.z, 2.5]] });
    wallPatches(g, wallTops, { rnd: mr, hang: 2 });
    basePatches(g, wallBases, slabs, baseStones, { rnd: mr, R });
    const anchors = [];
    const vis = wallTops.filter((b) => { const a = Math.atan2(b.position.x, -b.position.z) * 180 / Math.PI; return b.position.y > 2.5; });
    vis.sort(() => mr() - 0.5).slice(0, 6).forEach((b) => {
      const inward = new THREE.Vector3(-b.position.x, 0, -b.position.z).normalize();
      const bb = new THREE.Box3().setFromObject(b);
      // 先水平打到墙顶石块的内侧立面，再从上往下打，取内沿顶点
      const hz = new THREE.Raycaster(new THREE.Vector3(0, bb.max.y - 0.12, 0), inward.clone().negate()).intersectObject(b, false)[0]; if (!hz) return;
      const from = hz.point.clone().add(inward.clone().multiplyScalar(-0.06)); from.y = bb.max.y + 1;
      const h = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0)).intersectObject(b, false)[0];
      anchors.push({ p: new THREE.Vector3(hz.point.x, h ? h.point.y : bb.max.y - 0.05, hz.point.z), inward, mesh: b });
    });
    vines(g, anchors, { rnd: mr });
    if (location.search.includes('mossdbg')) { console.warn('vines', anchors.map((a) => a.p.toArray().map((v) => v.toFixed(1)).join(',')).join(' | ')); console.warn('patches', g.getObjectByName('mossPatches').children.map((m) => { m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere.center.toArray().map((v) => v.toFixed(1)).join(','); }).join(' | ')); console.warn('counts', ['mossPatches','mossBase','mossCracks','vines'].map((n) => n + ':' + g.getObjectByName(n).children.length).join(' '), 'base:', g.getObjectByName('mossBase').children.slice(0, 12).map((m) => { m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere.center.toArray().map((v) => v.toFixed(1)).join(','); }).join(' / ')); console.warn('cracks', g.getObjectByName('mossCracks').children.map((m) => { m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere.center.toArray().map((v) => v.toFixed(1)).join(','); }).join(' | ')); }
  }
  addBoxCoords(g);
  g.userData.holoMat = eHolo; g.userData.holoBase = eHolo.color.clone();
  return g;
}
