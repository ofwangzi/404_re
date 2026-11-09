import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { SLOTS, getPart, getPreset, presetAppearance, normalizeAppearance, restoreHex, DEFAULT_PRESET } from '../sys/appearance.js';
import { loadGlbAssets, instance, addPartGlb, dress, drive, partFile } from './glbHero.js';
import { loadPresetHero } from './presetHero.js';

// 访客角色：Q 版 base_body（头身比约 1:1），按「外观组件」拼装（数据见 sys/appearanceData.js，造型对照 07 / 07b）。
// · 每个组件的 shape 对应下面 SHAPES 里的一个程序化占位模型；美术给 glb 后在组件数据里加 model 字段替换，接口不变。
// · 颜色做法按美术 4.4：主色 / 肤色 / 发色 = 材质参数（MeshStandardMaterial.color，先过 restore 去饱和）；
//   图案和细节（格子、罗纹、号码 7、星月纹、答卷线）= 256² mask 贴图：R 第二色区域、G 图案、B AO，图案颜色固定不跟主色变。
// · 挂点：head_top / face / neck_acc / back / side_L，对应槽位 acc_head / acc_face / acc_neck / acc_back / acc_side。
export const HERO_COLORS = [ // 旧调试参数 ?look=<序号> 仍可用：只给上衣换色
  { id: 'ash', hex: '#B9B4C6' }, { id: 'mist', hex: '#8E7FB8' }, { id: 'cyan', hex: '#7FB8C8' }, { id: 'amber', hex: '#D49A62' }, { id: 'ink', hex: '#3A3646' },
];
const SC = 1.15; // 与 S1–S3 占位尺寸一致
// glb 身体换算：占位英雄光头顶 = (HEAD_Y + HEAD_R) × SC = 1.92m（屏幕上定稿的大小）；正式模型光头身高 A.height（≈1.64m，不含兜帽）
let GLB_SCALE = 1;
const RB = (w, h, d, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));
const HEAD_Y = 1.25, HEAD_R = 0.42;
// 挂点（base_body 局部坐标；正式骨骼 rig_chibi_v1 的空骨骼同名）
export const ATTACH = { head_top: [0, 1.62, 0], face: [0, 1.2, 0.41], neck_acc: [0, 0.88, 0], back: [0, 0.64, -0.2], side_L: [0.3, 0.46, 0] };

// ───── mask 贴图（程序生成，按种类缓存）：R = 第二色区域，G = 图案，B = AO（255 = 无遮蔽）─────
const maskCache = new Map();
function maskTex(kind) {
  if (maskCache.has(kind)) return maskCache.get(kind);
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = 'rgb(0,0,255)'; g.fillRect(0, 0, 256, 256);
  const G = (a) => `rgba(0,${Math.round(a * 255)},255,1)`;
  g.globalCompositeOperation = 'lighter';
  if (kind === 'plaid') { // 格子：横竖两组条纹，交叉处更深
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 256; i += 42) { g.fillStyle = G(0.35); g.fillRect(i, 0, 12, 256); g.fillRect(0, i, 256, 12); g.fillStyle = G(0.6); g.fillRect(i + 20, 0, 3, 256); g.fillRect(0, i + 20, 256, 3); }
    for (let i = 0; i < 256; i += 42) for (let j = 0; j < 256; j += 42) { g.fillStyle = G(0.55); g.fillRect(i, j, 12, 12); }
  } else if (kind === 'rib') { // 罗纹 / 针织：细竖条
    g.globalCompositeOperation = 'source-over'; for (let i = 0; i < 256; i += 10) { g.fillStyle = G(0.22); g.fillRect(i, 0, 4, 256); }
  } else if (kind === 'number7') { // 号码背心：胸前「7」+ 领口 / 袖口第二色滚边
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgb(255,0,255)'; g.fillRect(0, 0, 256, 18); g.fillRect(0, 238, 256, 18);
    g.fillStyle = G(1); g.font = 'bold 150px "IBM Plex Mono", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgb(255,0,255)'; g.fillText('7', 128, 136);
  } else if (kind === 'stars') { // 星月纹：散布的小星星和月牙
    g.globalCompositeOperation = 'source-over'; let s = 9; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    g.fillStyle = G(0.55); g.strokeStyle = G(0.55); g.lineWidth = 3;
    for (let i = 0; i < 26; i++) {
      const x = r() * 256, y = r() * 256, k = 5 + r() * 6;
      if (i % 5 === 0) { g.beginPath(); g.arc(x, y, k * 1.3, 0.6, Math.PI * 1.6); g.stroke(); continue; }
      g.beginPath(); for (let j = 0; j < 10; j++) { const a = (j / 10) * Math.PI * 2 - Math.PI / 2, rr = j % 2 ? k * 0.45 : k; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill();
    }
  } else if (kind === 'answer') { // 答卷：横线 + 左侧题号框（第二色 = 纸面白）
    g.globalCompositeOperation = 'source-over'; g.fillStyle = 'rgb(255,0,255)'; g.fillRect(24, 20, 208, 216);
    g.fillStyle = G(0.7); for (let y = 52; y < 228; y += 22) g.fillRect(70, y, 140 - (y % 3) * 12, 4);
    for (let y = 46; y < 228; y += 44) g.fillRect(40, y, 16, 16);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace;
  maskCache.set(kind, t); return t;
}

// ───── 组件形状（占位）。ctx: { add, M, MM, color, second, skin, side, capfit, hoodUp, part } ─────
const arms = (ctx, sleeve, { long = true, wide = 1, cuff = null } = {}) => {
  for (const sx of [-1, 1]) {
    const a = new THREE.Group(); a.userData.arm = true; a.position.set(sx * 0.29, 0.8, 0); a.rotation.z = sx * 0.32; ctx.body.add(a); // A-pose
    if (long) { ctx.add(RB(0.14 * wide, 0.36, 0.15 * wide, 0.05), sleeve, 0, -0.17, 0, a); if (cuff) ctx.add(RB(0.145 * wide, 0.05, 0.155 * wide, 0.02), cuff, 0, -0.34, 0, a); }
    else { ctx.add(RB(0.16, 0.15, 0.17, 0.05), sleeve, 0, -0.06, 0, a); ctx.add(RB(0.11, 0.24, 0.12, 0.045), ctx.skin, 0, -0.24, 0, a); }
    ctx.add(new THREE.SphereGeometry(0.07, 12, 8), ctx.skin, 0, -0.39, 0.005, a);
  }
};
const torso = (ctx, m, { w = 0.5, h = 0.46, d = 0.32, y = 0.63 } = {}) => ctx.add(RB(w, h, d, 0.08), m, 0, y, 0);
const fringe = (ctx, m, n = 5, { y = 1.5, tilt = 0.5, len = 0.14 } = {}) => { // 刘海：额前一排小块
  for (let i = 0; i < n; i++) { const t = (i / (n - 1) - 0.5) * 2, a = t * 0.9; const o = ctx.add(RB(0.15, len, 0.1, 0.04), m, Math.sin(a) * 0.36, y - Math.abs(t) * 0.06, Math.cos(a) * 0.33); o.rotation.set(tilt, a, -t * 0.25); }
};
const hairCap = (ctx, m, thetaLen = 0.45, r = 0.448) => ctx.add(new THREE.SphereGeometry(r, 32, 14, 0, Math.PI * 2, 0, Math.PI * thetaLen), m, 0, HEAD_Y + 0.01, -0.01);
const capfitBand = (ctx, m) => { const s = ctx.add(new THREE.SphereGeometry(0.452, 32, 10, Math.PI * 0.8, Math.PI * 1.4, Math.PI * 0.26, Math.PI * 0.24), m, 0, HEAD_Y + 0.01, -0.01); s.material.side = THREE.DoubleSide; }; // 压帽版：帽檐下露出的侧面和后脑（脸前留空）
const leg = (ctx, m, sx, { w = 0.2, h = 0.36, y = 0.24, d = 0.22 } = {}) => ctx.add(RB(w, h, d, 0.06), m, sx * 0.12, y, 0);
const sock = (ctx, sx, c = '#EDEAE2') => ctx.add(RB(0.135, 0.07, 0.145, 0.03), ctx.M(c), sx * 0.12, 0.1, 0);
const hood = (ctx, m, up) => {
  if (up) { const s = ctx.add(new THREE.SphereGeometry(0.5, 32, 16, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.74), m, 0, HEAD_Y + 0.02, -0.03); s.scale.set(1, 1.05, 1.05); s.material.side = THREE.DoubleSide; ctx.add(RB(0.24, 0.22, 0.2, 0.07), m, 0, HEAD_Y + 0.08, -0.48).rotation.x = -0.5; }
  else ctx.add(RB(0.42, 0.17, 0.16, 0.07), m, 0, 0.84, -0.18).rotation.x = 0.3;
};
export const SHAPES = {
  // 发型（capfit = 戴帽 / 兜帽时的压帽版：去掉头顶体积，只留刘海和下沿）
  hair_01(ctx, m) { // 短碎发
    if (ctx.capfit) { capfitBand(ctx, m); fringe(ctx, m, 5, { y: 1.44, len: 0.1 }); return; }
    hairCap(ctx, m); fringe(ctx, m, 6, { y: 1.47 });
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + 0.3; const c = ctx.add(new THREE.ConeGeometry(0.12, 0.17, 5), m, Math.sin(a) * 0.3, 1.58, Math.cos(a) * 0.3 - 0.05); c.rotation.set(Math.cos(a) * 1.15, 0, -Math.sin(a) * 1.15); } // 碎发：一圈外翘的发块
  },
  hair_02(ctx, m) { // 长直发
    if (!ctx.capfit) hairCap(ctx, m); else capfitBand(ctx, m);
    ctx.add(RB(0.78, 0.86, 0.2, 0.09), m, 0, 1.0, -0.27); for (const sx of [-1, 1]) ctx.add(RB(0.16, 0.66, 0.22, 0.07), m, sx * 0.38, 1.04, -0.03);
    fringe(ctx, m, 5, { y: ctx.capfit ? 1.44 : 1.46, tilt: 0.3, len: 0.16 });
  },
  hair_03(ctx, m) { // 波波头：齐下巴的圆弧外壳
    if (!ctx.capfit) hairCap(ctx, m, 0.5, 0.455); else capfitBand(ctx, m);
    const s = ctx.add(new THREE.CylinderGeometry(0.47, 0.5, 0.36, 28, 1, true, Math.PI * 0.32, Math.PI * 1.36), m, 0, 1.12, -0.02); s.rotation.y = Math.PI; s.material.side = THREE.DoubleSide;
    fringe(ctx, m, 6, { y: 1.45, tilt: 0.25, len: 0.15 });
  },
  hair_04(ctx, m) { // 丸子头：头顶两侧两个发髻
    if (!ctx.capfit) { hairCap(ctx, m); for (const sx of [-1, 1]) ctx.add(new THREE.SphereGeometry(0.15, 18, 12), m, sx * 0.26, 1.62, -0.02); } else capfitBand(ctx, m);
    fringe(ctx, m, 5, { y: 1.46, len: 0.12 });
  },
  hair_05(ctx, m) { // 自然卷：一圈小卷
    if (!ctx.capfit) hairCap(ctx, m, 0.47, 0.455); else capfitBand(ctx, m);
    let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 30; i++) {
      const a = r() * Math.PI * 2, el = (ctx.capfit ? 0.05 : -0.15) + r() * (ctx.capfit ? 0.25 : 0.95); if (Math.cos(a) > 0.55 && el < 0.45) continue; // 留出脸
      ctx.add(new THREE.SphereGeometry(0.09 + r() * 0.04, 10, 8), m, Math.sin(a) * Math.cos(el) * 0.45, HEAD_Y + 0.05 + Math.sin(el) * 0.42, Math.cos(a) * Math.cos(el) * 0.45 - 0.02);
    }
    fringe(ctx, m, 5, { y: 1.46, len: 0.12 });
  },
  // 上衣
  top_01(ctx, m) { // 连帽卫衣：兜帽放下、抽绳（第二色）、袋鼠兜
    torso(ctx, m); ctx.add(RB(0.32, 0.12, 0.03, 0.02), ctx.M(ctx.color.clone().multiplyScalar(0.85)), 0, 0.52, 0.16);
    ctx.add(RB(0.5, 0.06, 0.33, 0.03), ctx.M(ctx.color.clone().multiplyScalar(0.9)), 0, 0.42, 0);
    hood(ctx, m, false); for (const sx of [-1, 1]) ctx.add(RB(0.025, 0.17, 0.02, 0.01), ctx.M(ctx.second), sx * 0.07, 0.75, 0.17);
    arms(ctx, m, { cuff: ctx.M(ctx.color.clone().multiplyScalar(0.9)) });
  },
  top_02(ctx, m) { // 兜帽卫衣：兜帽戴着（头顶有配饰时自动放下）
    torso(ctx, m); ctx.add(RB(0.5, 0.06, 0.33, 0.03), ctx.M(ctx.color.clone().multiplyScalar(0.9)), 0, 0.42, 0);
    hood(ctx, m, ctx.hoodUp); for (const sx of [-1, 1]) ctx.add(RB(0.025, 0.19, 0.02, 0.01), ctx.M(ctx.second), sx * 0.08, 0.76, 0.17);
    arms(ctx, m, { cuff: ctx.M(ctx.color.clone().multiplyScalar(0.9)) });
  },
  top_03(ctx, m) { // 长外套：盖过大腿、领子、两排扣子（第二色）
    ctx.add(RB(0.56, 0.72, 0.36, 0.08), m, 0, 0.5, 0);
    ctx.add(new THREE.BoxGeometry(0.02, 0.64, 0.02), ctx.M(ctx.color.clone().multiplyScalar(0.72)), 0, 0.5, 0.181);
    for (const y of [0.74, 0.6, 0.46]) for (const sx of [-1, 1]) ctx.add(new THREE.SphereGeometry(0.022, 8, 6), ctx.M(ctx.second), sx * 0.06, y, 0.185);
    for (const sx of [-1, 1]) { const c = ctx.add(RB(0.16, 0.12, 0.04, 0.02), m, sx * 0.1, 0.83, 0.16); c.rotation.z = sx * 0.6; }
    for (const sx of [-1, 1]) ctx.add(RB(0.12, 0.08, 0.02, 0.02), ctx.M(ctx.color.clone().multiplyScalar(0.85)), sx * 0.15, 0.4, 0.185);
    arms(ctx, m, { wide: 1.08 });
  },
  top_04(ctx, m) { torso(ctx, m, { w: 0.48 }); ctx.add(new THREE.TorusGeometry(0.1, 0.018, 6, 20, Math.PI), ctx.M(ctx.color.clone().multiplyScalar(0.9)), 0, 0.86, 0.06).rotation.x = Math.PI / 2 + 0.3; arms(ctx, m, { long: false }); }, // 短袖 T 恤
  top_05(ctx, m) { // 宽松毛衣：罗纹贴图 + 下摆 / 袖口罗纹
    const mm = ctx.MM({ pattern: 'rib' }); torso(ctx, mm, { w: 0.56, h: 0.48, d: 0.36, y: 0.62 });
    ctx.add(RB(0.56, 0.08, 0.37, 0.03), ctx.MM({ pattern: 'rib', k: 0.9 }), 0, 0.4, 0); ctx.add(new THREE.TorusGeometry(0.13, 0.035, 8, 20), mm, 0, 0.87, 0).rotation.x = Math.PI / 2;
    arms(ctx, mm, { wide: 1.15, cuff: ctx.MM({ pattern: 'rib', k: 0.9 }) });
  },
  top_06(ctx, m) { // 格子衬衫：格子贴图、领子、扣子
    const mm = ctx.MM({ pattern: 'plaid', patternColor: '#6A4434' }); torso(ctx, mm, { w: 0.5 });
    for (const sx of [-1, 1]) { const c = ctx.add(RB(0.15, 0.1, 0.04, 0.02), mm, sx * 0.08, 0.85, 0.15); c.rotation.z = sx * 0.55; }
    for (const y of [0.76, 0.66, 0.56, 0.46]) ctx.add(new THREE.SphereGeometry(0.016, 8, 6), ctx.M(ctx.second), 0, y, 0.165);
    arms(ctx, mm);
  },
  top_07(ctx, m) { // 号码背心（运动场）：灰色长袖打底 + 无袖背心，胸前「7」
    const under = ctx.M(restoreHex(ctx.part.under || '#B9B4AE')); torso(ctx, under, { w: 0.48 }); arms(ctx, under);
    torso(ctx, m, { w: 0.5, h: 0.44, d: 0.34, y: 0.61 });
    const front = ctx.MM({ pattern: 'number7' }); const pl = ctx.add(new THREE.PlaneGeometry(0.42, 0.38), front, 0, 0.6, 0.172);
    pl.castShadow = false;
  },
  top_08(ctx, m) { // 像素电路卫衣（序章：地图柱修好）
    SHAPES.top_01(ctx, m); const e = ctx.M('#9FD8FF', 0.4, { emissive: '#7FB8FF', emissiveIntensity: 0.6 });
    [[-0.12, 0.7, 0.16, 0.012], [0.05, 0.64, 0.012, 0.12], [0.1, 0.72, 0.1, 0.012], [-0.08, 0.58, 0.012, 0.08]].forEach(([x, y, w, h]) => ctx.add(new THREE.BoxGeometry(w, h, 0.01), e, x, y, 0.165));
  },
  // 下装
  bottom_01(ctx, m) { for (const sx of [-1, 1]) { leg(ctx, m, sx); ctx.add(RB(0.215, 0.06, 0.235, 0.03), ctx.M(ctx.color.clone().multiplyScalar(1.15)), sx * 0.12, 0.09, 0); } }, // 长裤（卷边）
  bottom_02(ctx, m) { for (const sx of [-1, 1]) { ctx.add(RB(0.22, 0.17, 0.24, 0.05), m, sx * 0.12, 0.33, 0); ctx.add(RB(0.13, 0.22, 0.14, 0.05), ctx.skin, sx * 0.12, 0.17, 0); sock(ctx, sx); } }, // 短裤
  bottom_03(ctx, m) { for (const sx of [-1, 1]) leg(ctx, m, sx, { w: 0.17, d: 0.19 }); }, // 打底裤
  bottom_04(ctx, m) { for (const sx of [-1, 1]) { leg(ctx, m, sx, { w: 0.22, d: 0.24 }); ctx.add(RB(0.04, 0.12, 0.12, 0.02), ctx.M(ctx.color.clone().multiplyScalar(0.85)), sx * 0.235, 0.24, 0); } }, // 工装裤（侧袋）
  bottom_05(ctx, m) { // 百褶裙：多边形外扩 + flatShading 出褶
    const s = ctx.add(new THREE.CylinderGeometry(0.26, 0.36, 0.22, 18, 1, true), m, 0, 0.34, 0); s.material.flatShading = true; s.material.side = THREE.DoubleSide;
    for (const sx of [-1, 1]) { ctx.add(RB(0.13, 0.32, 0.14, 0.05), ctx.skin, sx * 0.11, 0.24, 0); sock(ctx, sx); }
  },
  // 鞋（ctx.side = -1 左 / 1 右；第二色 = 鞋底 / 鞋头）
  shoe_01(ctx, m) { const x = ctx.side * 0.12; ctx.add(RB(0.22, 0.1, 0.3, 0.04), m, x, 0.06, 0.03); ctx.add(RB(0.23, 0.035, 0.31, 0.015), ctx.M(ctx.second), x, 0.018, 0.03); for (const z of [0.08, 0.12]) ctx.add(new THREE.BoxGeometry(0.1, 0.012, 0.015), ctx.M('#F3F0E7'), x, 0.11, z); }, // 低帮球鞋
  shoe_02(ctx, m) { const x = ctx.side * 0.12; ctx.add(RB(0.23, 0.2, 0.3, 0.06), m, x, 0.11, 0.02); ctx.add(RB(0.24, 0.035, 0.31, 0.015), ctx.M(ctx.second), x, 0.018, 0.02); }, // 短靴
  shoe_03(ctx, m) { const x = ctx.side * 0.12; ctx.add(RB(0.21, 0.08, 0.3, 0.04), m, x, 0.05, 0.03); ctx.add(RB(0.215, 0.025, 0.1, 0.01), ctx.M(ctx.second), x, 0.09, 0.08); ctx.add(RB(0.22, 0.025, 0.31, 0.01), ctx.M(ctx.second), x, 0.013, 0.03); }, // 乐福鞋
  shoe_04(ctx, m) { const x = ctx.side * 0.12; ctx.add(RB(0.22, 0.2, 0.3, 0.05), m, x, 0.11, 0.03); ctx.add(RB(0.23, 0.04, 0.31, 0.015), ctx.M(ctx.second), x, 0.02, 0.03); ctx.add(RB(0.2, 0.05, 0.08, 0.02), ctx.M(ctx.second), x, 0.05, 0.16); }, // 高帮鞋
  shoe_05(ctx, m) { const x = ctx.side * 0.12; ctx.add(new THREE.CylinderGeometry(0.115, 0.11, 0.26, 18), m, x, 0.15, 0); ctx.add(RB(0.22, 0.08, 0.3, 0.04), m, x, 0.05, 0.03); ctx.add(new THREE.TorusGeometry(0.113, 0.014, 6, 18), ctx.M(ctx.second), x, 0.28, 0).rotation.x = Math.PI / 2; ctx.add(RB(0.23, 0.03, 0.31, 0.01), ctx.M(ctx.second), x, 0.015, 0.03); }, // 雨靴
  shoe_06(ctx, m) { const x = ctx.side * 0.12; ctx.add(RB(0.21, 0.08, 0.3, 0.04), m, x, 0.05, 0.03); ctx.add(RB(0.22, 0.03, 0.31, 0.012), ctx.M(ctx.second), x, 0.015, 0.03); for (const sx of [-1, 1]) ctx.add(new THREE.BoxGeometry(0.01, 0.05, 0.05), ctx.M(ctx.color.clone().multiplyScalar(0.7)), x + sx * 0.1, 0.07, -0.02); }, // 一脚蹬
  // 配饰
  acc_01(ctx, m) { // 鸭舌帽（head_top）
    ctx.add(new THREE.SphereGeometry(0.455, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.38), m, 0, HEAD_Y + 0.03, -0.01);
    const b = ctx.add(new THREE.CylinderGeometry(0.27, 0.27, 0.035, 24), m, 0, HEAD_Y + 0.27, 0.3); b.scale.set(1.05, 1, 0.75); b.rotation.x = 0.12;
    ctx.add(new THREE.SphereGeometry(0.035, 8, 6), m, 0, HEAD_Y + 0.48, 0);
  },
  acc_02(ctx, m) { // 毛线帽：罗纹 + 翻边
    const mm = ctx.MM({ pattern: 'rib' });
    ctx.add(new THREE.SphereGeometry(0.47, 32, 14, 0, Math.PI * 2, 0, Math.PI * 0.42), mm, 0, HEAD_Y + 0.06, -0.01).scale.set(1, 1.12, 1);
    ctx.add(new THREE.CylinderGeometry(0.475, 0.475, 0.12, 32), ctx.MM({ pattern: 'rib', k: 0.9 }), 0, HEAD_Y + 0.25, -0.01);
  },
  acc_03(ctx, m) { // 双肩包（back）
    ctx.add(RB(0.42, 0.44, 0.2, 0.07), m, 0, 0.66, -0.26); ctx.add(RB(0.32, 0.16, 0.06, 0.03), ctx.M(ctx.second), 0, 0.55, -0.38); ctx.add(RB(0.42, 0.1, 0.21, 0.04), ctx.M(ctx.color.clone().multiplyScalar(0.88)), 0, 0.84, -0.25);
    for (const sx of [-1, 1]) ctx.add(new THREE.BoxGeometry(0.05, 0.42, 0.02), ctx.M(ctx.second), sx * 0.15, 0.66, 0.17);
  },
  acc_04(ctx, m) { // 围巾（neck）：绕颈一圈 + 前面垂下一条，末端流苏
    const t = ctx.add(new THREE.TorusGeometry(0.2, 0.07, 10, 24), m, 0, 0.87, 0); t.rotation.x = Math.PI / 2; t.scale.set(1.15, 1, 1);
    const tail = ctx.add(RB(0.11, 0.34, 0.05, 0.03), m, 0.1, 0.68, 0.2); tail.rotation.z = 0.12;
    for (let i = 0; i < 4; i++) ctx.add(new THREE.BoxGeometry(0.015, 0.05, 0.015), m, 0.07 + i * 0.025, 0.49, 0.2);
  },
  acc_05(ctx, m) { // 圆框眼镜（face）
    for (const sx of [-1, 1]) { ctx.add(new THREE.TorusGeometry(0.085, 0.014, 8, 6), m, sx * 0.135, 1.2, 0.405).rotation.z = Math.PI / 6; ctx.add(new THREE.BoxGeometry(0.012, 0.012, 0.3), m, sx * 0.22, 1.21, 0.26); }
    ctx.add(new THREE.BoxGeometry(0.08, 0.014, 0.014), m, 0, 1.22, 0.415);
  },
  acc_06(ctx, m) { // 斜挎包（side）：斜背带 + 腰侧小包
    const s = ctx.add(new THREE.BoxGeometry(0.04, 0.62, 0.34), ctx.M(ctx.color.clone().multiplyScalar(0.8)), 0, 0.64, 0); s.rotation.z = -0.62; s.scale.set(1, 1, 1.02);
    ctx.add(RB(0.22, 0.18, 0.09, 0.04), m, 0.28, 0.44, 0.08); ctx.add(RB(0.22, 0.08, 0.095, 0.03), ctx.M(ctx.color.clone().multiplyScalar(0.85)), 0.28, 0.5, 0.085);
  },
  acc_07(ctx, m) { // 外卖头盔（断桥工地）
    ctx.add(new THREE.SphereGeometry(0.52, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), m, 0, HEAD_Y - 0.02, -0.02);
    const v = ctx.add(new THREE.SphereGeometry(0.525, 32, 6, -Math.PI * 0.32, Math.PI * 0.64, Math.PI * 0.42, Math.PI * 0.1), ctx.M('#2E2E33', 0.3), 0, HEAD_Y - 0.02, -0.02); v.material.side = THREE.DoubleSide;
  },
  acc_08(ctx, m) { // 答卷披肩（自习室，neck）：搭在肩上的短披肩 + 胸前一张答卷
    const c = ctx.add(new THREE.CylinderGeometry(0.2, 0.42, 0.42, 20, 1, true), m, 0, 0.66, -0.02); c.material.side = THREE.DoubleSide;
    ctx.add(new THREE.PlaneGeometry(0.26, 0.3), ctx.MM({ pattern: 'answer', second: '#F2EFE6', patternColor: '#5A5A66' }), 0, 0.6, 0.235).rotation.x = -0.25;
  },
  acc_09(ctx, m) { // 星纹斗篷（占卜小屋，back）：长斗篷 + 兜帽 + 领口蝴蝶结
    const mm = ctx.MM({ pattern: 'stars', patternColor: '#F2E6EA' });
    const c = ctx.add(new THREE.CylinderGeometry(0.22, 0.52, 0.86, 24, 1, true, Math.PI * 0.18, Math.PI * 1.64), mm, 0, 0.47, -0.02); c.rotation.y = Math.PI; c.material.side = THREE.DoubleSide;
    hood(ctx, mm, ctx.hoodUp);
    for (const sx of [-1, 1]) ctx.add(new THREE.ConeGeometry(0.045, 0.09, 8), m, sx * 0.05, 0.85, 0.2).rotation.z = sx * Math.PI / 2;
  },
  acc_10(ctx, m) { // 空瓶挂件（序章售货机，side）
    ctx.add(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 12), ctx.M('#9FD8FF', 0.15, { transparent: true, opacity: 0.75 }), 0.3, 0.4, 0.02);
    ctx.add(new THREE.CylinderGeometry(0.025, 0.025, 0.05, 8), ctx.M('#E8E3D6'), 0.3, 0.5, 0.02);
    ctx.add(new THREE.TorusGeometry(0.03, 0.006, 6, 12), ctx.M('#8E8C88'), 0.3, 0.55, 0.02);
  },
};

// 材质 / 网格小工具（角色和组件图标共用）
function kit(body) {
  const mats = new Set();
  const M = (color, rough = 0.7, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra }); mats.add(m); return m; };
  const add = (geo, m, x, y, z, parent = body) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; o.userData.part = m; parent.add(o); return o; };
  // 带 mask 贴图的材质：主色仍是 material.color（可换色），R 区换成第二色、G 区叠图案色、B 做 AO
  const maskMat = (color, { pattern, second = '#E8E3D6', patternColor = '#2E2A33', k = 1 }) => {
    const m = M(new THREE.Color(color).multiplyScalar(k)); m.defines = { ...(m.defines || {}), USE_UV: '' };
    const uni = { uMask: { value: maskTex(pattern) }, uSecond: { value: new THREE.Color(restoreHex(second)) }, uPattern: { value: new THREE.Color(restoreHex(patternColor)) } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMask; uniform vec3 uSecond, uPattern;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 mk = texture2D(uMask, vUv).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, uSecond, mk.r); diffuseColor.rgb = mix(diffuseColor.rgb, uPattern, mk.g); diffuseColor.rgb *= mix(0.6, 1.0, mk.b); }');
    };
    m.customProgramCacheKey = () => 'hero-mask'; return m;
  };
  return { mats, M, add, maskMat };
}
// 往 ctx 里装一个组件
function buildPart(ctx, part, hex, slotId) {
  ctx.color = new THREE.Color(hex); ctx.second = new THREE.Color(restoreHex(part.second || '#E8E3D6')); ctx.part = part;
  ctx.side = slotId === 'shoe_L' ? 1 : -1; // 角色自己的左脚 = 面向镜头时画面右侧
  ctx.MM = (o = {}) => ctx.maskMat(hex, { second: part.second, ...o });
  SHAPES[part.shape]?.(ctx, ctx.M(ctx.color, 0.7));
}
// 单个组件的模型（编辑器组件格的小图标用）；颜色 = 组件主色或指定色
export function makePartModel(partId, hex) {
  const part = getPart(partId), group = new THREE.Group(); if (!part) return { group, dispose() {} };
  const k = kit(group), skin = k.M(restoreHex('#E8C9AE'), 0.6);
  const ctx = { ...k, body: group, skin, capfit: false, hoodUp: false };
  buildPart(ctx, part, restoreHex(hex || part.color), part.catalog === 'shoe' ? 'shoe_R' : null);
  // 图标里不要露出皮肤（手、腿）
  group.traverse((o) => { if (o.isMesh && o.material === skin) o.visible = false; });
  return { group, dispose() { k.mats.forEach((m) => m.dispose()); group.traverse((o) => o.geometry?.dispose()); } };
}

// glb 身体上的程序化兜底组件：按部位把占位模型（大头比例）映射到正式骨架上，并挂到对应骨骼/挂点
const POINT_ATTACH = { head: 'head_top', face: 'face', neck: 'neck_acc', back: 'back', side: 'side_L' };
const GLB_HIDE_FOR = { top: ['body_chest', 'body_upper_arm_L', 'body_upper_arm_R', 'body_lower_arm_L', 'body_lower_arm_R', 'body_hand_L', 'body_hand_R'], bottom: ['body_pelvis', 'body_upper_leg_L', 'body_upper_leg_R'], shoe_L: ['body_foot_L'], shoe_R: ['body_foot_R'] };
const GLB_STAGE = (n) => (/foot/.test(n) ? 0 : /leg|pelvis/.test(n) ? 1 : /arm|hand/.test(n) ? 3 : /head|face/.test(n) ? 4 : 2);

// 角色专用暖补光（用户 11/4）：#FFD2B0、低强度、从角色前上方打、跟着角色走。
// three 的灯光不能按物体分层，所以做成「只编进角色材质的一盏灯」：同一套 uniform 注入角色的每个材质，场景灯光完全不动。
// 方向在 main 每帧按「镜头前上方」更新（视空间），所以永远是正面补光。?hero_fill=0 关掉，?hero_fill=<强度> 调。
export const HERO_FILL = { color: { value: new THREE.Color('#FFD2B0') }, dir: { value: new THREE.Vector3(0, 0.6, 0.8).normalize() }, k: { value: 0.28 } };
function addFill(m) {
  if (m.userData.fill || !m.isMeshStandardMaterial) return; m.userData.fill = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.uniforms.uFillC = HERO_FILL.color; sh.uniforms.uFillD = HERO_FILL.dir; sh.uniforms.uFillK = HERO_FILL.k;
    sh.fragmentShader = 'uniform vec3 uFillC; uniform vec3 uFillD; uniform float uFillK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight += diffuseColor.rgb * uFillC * uFillK * (0.5 + 0.5 * max(dot(normal, uFillD), 0.0));\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|fill'; m.needsUpdate = true;
}
export function makeHero(appearance = presetAppearance(DEFAULT_PRESET), { glb = false, fill = false } = {}) {
  const group = new THREE.Group();
  const body = new THREE.Group(); group.add(body);
  let override = null, clip = null, app = normalizeAppearance(appearance), topTint = null;
  const { mats, M, add, maskMat } = kit(body);
  let A = null, inst = null; // glb 资源 / 本英雄的骨架实例
  let preset = null, requestedModel = null, ready = Promise.resolve(false), stages = null;

  function buildGlb() {
    GLB_SCALE = ((HEAD_Y + HEAD_R) * SC) / A.height; // 屏幕上大小和占位英雄一致
    inst = instance(A); const S = GLB_SCALE / SC; inst.root.scale.setScalar(S); body.add(inst.root);
    const P = app.parts, Cc = app.colors;
    for (const [n, m] of Object.entries(inst.meshes)) { m.visible = true; m.material = m.material.clone(); m.material.userData = { ...m.material.userData }; mats.add(m.material); dress(m.material, n === 'body_face' ? '#2E2E33' : app.skin, '#E3A49A'); m.userData.stage = GLB_STAGE(n); }
    const head = getPart(P.acc_head), backAcc = getPart(P.acc_back), top = getPart(P.top);
    const hoodUp = !head && (top?.hoodUp || backAcc?.hoodUp);
    inst.root.updateMatrixWorld(true);
    const W = (name) => inst.bones[name].getWorldPosition(new THREE.Vector3()).applyMatrix4(inst.root.matrixWorld.clone().invert()); // 骨骼在 glb 自身坐标里的位置（绑定姿势）
    const hips = W('hips').y, neck = W('neck').y;
    for (const s of SLOTS) {
      const part = getPart(P[s.id]); if (!part) continue;
      let hex = Cc[s.id] || part.color; if (s.id === 'top' && topTint) hex = topTint;
      const g = A.parts[partFile(part, s.id, !!head || hoodUp)];
      if (g) { for (const m of addPartGlb(inst, g, { color: hex, second: part.second, hoodUp })) { m.userData.stage = s.id === 'top' && m.userData.variant === 'hoodUp' ? 4 : STAGE[s.id] ?? 2; m.userData.vis0 = true; mats.add(m.material); } continue; }
      // 兜底：程序化占位（大头比例）映射到 glb 骨架
      const tmp = new THREE.Group(), k2 = kit(tmp);
      const ctx = { add: k2.add, M: k2.M, maskMat: k2.maskMat, body: tmp, skin: k2.M(restoreHex(app.skin), 0.6), side: 0, color: null, second: null, part: null, capfit: !!head || hoodUp, hoodUp };
      buildPart(ctx, part, restoreHex(hex), s.id); k2.mats.forEach((m) => mats.add(m));
      for (const h of GLB_HIDE_FOR[s.id] || []) if (inst.meshes[h]) inst.meshes[h].visible = false;
      tmp.updateMatrixWorld(true);
      const units = []; tmp.children.forEach((c) => units.push(c)); // 手臂组整组走
      for (const c of units) {
        const p = c.position.clone(); let bone, map;
        if (['hair', 'acc_head', 'acc_face'].includes(s.id)) { const k = A.head.r / HEAD_R; bone = 'head'; map = (v) => v.clone().sub(new THREE.Vector3(0, HEAD_Y, 0)).multiplyScalar(k).add(new THREE.Vector3(0, A.head.y, 0)); c.scale.multiplyScalar(k); }
        else if (s.id === 'top') {
          if (c.userData.arm) { const sx = Math.sign(p.x); bone = sx > 0 ? 'upper_arm_L' : 'upper_arm_R'; const t = W(bone); map = () => t; c.scale.multiplyScalar(0.82); }
          else { const ky = (neck - hips) / (0.88 - 0.42); bone = 'chest'; map = (v) => new THREE.Vector3(v.x * 0.9, hips + (v.y - 0.42) * ky, v.z * 0.85); c.scale.multiply(new THREE.Vector3(0.9, ky, 0.85)); }
        } else if (s.id === 'bottom' || s.id.startsWith('shoe')) {
          const ky = hips / 0.42; bone = s.id === 'shoe_L' ? 'foot_L' : s.id === 'shoe_R' ? 'foot_R' : p.x > 0.02 ? 'upper_leg_L' : p.x < -0.02 ? 'upper_leg_R' : 'hips';
          map = (v) => new THREE.Vector3(v.x * 0.8, v.y * ky, v.z * 0.9); c.scale.multiply(new THREE.Vector3(0.8, s.id === 'bottom' ? ky : 1, 0.9));
        } else { const key = POINT_ATTACH[part.point] || 'back', o = new THREE.Vector3(...ATTACH[key]), t = inst.attach[key]; bone = t; const tp = t.getWorldPosition(new THREE.Vector3()).applyMatrix4(inst.root.matrixWorld.clone().invert()); map = (v) => v.clone().sub(o).multiplyScalar(0.85).add(tp); c.scale.multiplyScalar(0.85); }
        c.position.copy(map(p)); inst.root.add(c); c.updateMatrixWorld(true);
        (typeof bone === 'string' ? inst.bones[bone] : bone).attach(c);
      }
      for (const c of units) c.traverse((o) => { if (o.isMesh && o.userData.stage === undefined) { let arm = !!c.userData.arm; o.userData.stage = arm ? 3 : STAGE[s.id] ?? 2; o.userData.vis0 = o.visible; } });
    }
    for (const m of Object.values(inst.meshes)) m.userData.vis0 = m.visible;
    inst.root.traverse((o) => { if (o.isMesh && !o.userData.part) o.userData.part = o.material; });
  }

  function build() {
    const model = getPreset(app.basePreset)?.model;
    if (model && model === requestedModel) return;
    requestedModel = model;
    preset?.dispose();
    preset = null;
    delete group.userData.presetModel;
    body.clear(); mats.forEach((m) => m.dispose()); mats.clear(); inst = null;
    if (model) {
      ready = loadPresetHero(model, 1.7).then((loaded) => {
        if (ready !== pending) { loaded.dispose(); return false; }
        preset = loaded;
        body.add(preset.root);
        group.userData.presetModel = model;
        for (const mesh of preset.meshes) [].concat(mesh.material).forEach((m) => mats.add(m));
        apply();
        setBuild(stages);
        return true;
      }).catch((error) => {
        console.warn('[hero] 预设加载失败', model, error);
        if (ready === pending) requestedModel = null;
        return false;
      });
      const pending = ready;
      return;
    }
    if (A) { buildGlb(); apply(); return; }
    const P = app.parts, Cc = app.colors;
    const skin = M(restoreHex(app.skin), 0.6);
    const head = getPart(P.acc_head), backAcc = getPart(P.acc_back), top = getPart(P.top);
    const hoodUp = !head && (top?.hoodUp || backAcc?.hoodUp); // 兜帽：头顶没戴东西时才戴上
    const ctx = { add, M, maskMat, body, skin, side: 0, color: null, second: null, part: null, capfit: !!head || hoodUp, hoodUp };
    // base_body：头、眼睛、腮红、脖子
    add(new THREE.SphereGeometry(HEAD_R, 32, 20), skin, 0, HEAD_Y, 0);
    const eye = M('#2E2E33', 0.4); for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.036, 10, 8), eye, sx * 0.13, 1.2, 0.395).scale.set(1, 1.3, 0.5);
    const blush = M('#E3A49A', 0.9, { transparent: true, opacity: 0.55 }); for (const sx of [-1, 1]) add(new THREE.CircleGeometry(0.05, 16), blush, sx * 0.22, 1.12, 0.37).rotation.y = sx * 0.55;
    tag('head');
    add(new THREE.CylinderGeometry(0.09, 0.1, 0.1, 12), skin, 0, 0.88, 0); tag('top');
    for (const s of SLOTS) {
      const part = getPart(P[s.id]); if (!part) continue;
      let hex = restoreHex(Cc[s.id] || part.color); if (s.id === 'top' && topTint) hex = topTint;
      buildPart(ctx, part, hex, s.id); tag(s.id);
    }
    apply();
  }
  // 拼合分段（用户 11/3，参考 P03②）：鞋 → 腿 → 上衣 → 手臂 → 头
  const STAGE = { shoe_L: 0, shoe_R: 0, bottom: 1, top: 2, acc_neck: 2, acc_back: 2, acc_side: 2, head: 4, hair: 4, acc_head: 4, acc_face: 4 };
  function tag(slot) { body.traverse((o) => { if (!o.isMesh || o.userData.stage !== undefined) return; let arm = false; for (let p = o.parent; p && p !== body; p = p.parent) if (p.userData.arm) arm = true; o.userData.stage = arm ? 3 : STAGE[slot] ?? 2; o.userData.vis0 = o.visible; }); }
  function apply() {
    body.traverse((o) => { if (o.isMesh) { o.material = override || o.userData.part; o.castShadow = !override; } });
    if (fill && !override) body.traverse((o) => { if (o.isMesh) [].concat(o.material).forEach(addFill); });
    for (const m of mats) { m.clippingPlanes = clip ? [clip] : null; m.needsUpdate = true; }
  }
  function setBuild(f) {
    stages = f;
    body.traverse((o) => {
      if (!o.isMesh || o.userData.stage === undefined) return;
      const k = f === null ? 1 : THREE.MathUtils.clamp(f[o.userData.stage] ?? 0, 0, 1);
      o.visible = o.userData.vis0 && k > 0;
      if (o.isSkinnedMesh || preset) return;
      o.scale.copy(o.userData.s0 ??= o.scale.clone());
      if (k > 0 && k < 1) o.scale.multiplyScalar(0.55 + 0.45 * k);
    });
  }
  group.scale.setScalar(SC);
  build();
  if (glb && !requestedModel) {
    ready = loadGlbAssets().then((a) => { A = a; if (a && !requestedModel) build(); return !!a; });
  }
  return {
    group,
    get appearance() { return structuredClone(app); },
    setAppearance(a) { app = normalizeAppearance(a); build(); },
    setPreset(id) { app = presetAppearance(id); build(); },
    setLook(l) { if (l?.hex || l?.color) { topTint = l.hex || l.color; build(); } }, // 旧接口（?look=）
    setOverride(m) { override = m; apply(); },   // 全身换成一种材质（全息 / 404 乱码闪烁）
    setClip(p) { clip = p; apply(); },
    stageMeshes() { const out = [[], [], [], [], []]; body.traverse((o) => { if (o.isMesh && o.userData.vis0) out[o.userData.stage].push(o); }); return out; },
    setBuild,
    height: 1.7 * SC,
    get ready() { return ready; }, get kind() { return preset ? 'preset' : inst ? 'glb' : 'proc'; }, get glbScale() { return preset?.scale ?? (inst ? GLB_SCALE : null); },
    // 动画（只 glb）：speed 米/秒，air 在空中，jumpStart 起跳那一帧
    animate(dt, st) {
      const rig = preset || inst;
      if (rig) drive(rig, dt, st);
    },
    get motion() { return (preset || inst)?.cur ?? null; },
    pose(name, t) { const rig = preset || inst; if (!rig) return; const a = rig.actions[name]; if (!a) return; rig.mixer.stopAllAction(); a.reset().play(); a.paused = true; a.time = t; rig.mixer.update(0); rig.cur = null; }, // 截图定格
  };
}
