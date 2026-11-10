import * as THREE from 'three';
import {
  rbox, rubble, stone, extrude, roundedPoly, clipPoly, frame, cyl, mesh, smooth, tube,
} from '../room/shapes.js';
import { rng } from '../room/helpers.js';
import {
  R, SPAWN, SPOTS, STALL, STOOL, PROPS, CORRIDOR_HALF, corridorDistance, CORNER_CENTERS,
} from './layout.js';
import { bindCh1Textures, composeRecord, texturesReady } from './textures.js';

// U1-01 场景 + U1-02 §5.1「先修房间」/ §3.4「场景道具」。
//
// 2026-11-10 第三轮（U1-02）要点：
//  1. 默认开场（不带参数）必须全灰盒：彩色地面 / 苔藓 / 绿植 / 藤蔓 / 棋盘格贴片
//     只在 ?tint= 对应角落或 ?tint=all 出现。
//  2. 地上不画任何圈：出生圈、NPC 脚下圈、空位虚线圈全部删除（22:40–22:47 决定）。
//     调试用的活动圈 / 6m / 3.4m 圈由 main.js 在 ?npcdebug=1 时另画，默认不可见。
//  3. 右后方灰框默认暗、不发光；发光新门只在 ?tint=all（1-B 打完）出现。
//  4. 老张开张前坐摊位右侧外小凳、盖布只盖柜台；1-1 后掀布、站柜台后。
//  5. §3.4 道具全部到位：篮筐 / 篮球 / 小凳 / 盖布 / 货箱 / 价目牌 / 起跑线 /
//     纪录牌 / 工位 / 单杠 / 四个锥桶。默认灰，随各自角落上色，除起跑线外都有碰撞。
//  6. 通道（出生点→各 NPC / 灰框）两侧 1.5m 内不放杂物，见 corridorWarnings。
//
// 保留 v2/v3 的建模语言：连续弧墙、中央高背板、Voronoi 石板、大块外沿、
// 粗方柱栏杆、扁悬浮板、板条木箱、错位石墩、程序化贴图兜底。

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, metalness: 0, flatShading: true, ...o });

// G = 灰盒白模，C = 上色。每个陈设通过 reg(o, gm, cm, cornerKey) 注册，
// setTint 按「整间上色 or 该角落上色」切换材质，不再为每角建两套完整 group。
const G = {
  floor: M('#d5d3dc'), floorB: M('#cbc9d4'), wall: M('#c4c2cd'), wallB: M('#b5b3c0'),
  wallC: M('#dad8e2'), rim: M('#bcbac6'), dark: M('#a5a3b0'), under: M('#8e8c99'),
  white: M('#eceaf1'), cube: M('#dedce5'), panel: M('#9c9aa8'), line: M('#f4f3f8'),
  wood: M('#d0ced8'), woodDark: M('#b6b4c0'), deep: M('#6e6c79'),
};
const C = {
  floor: M('#7c6aa6'), floorB: M('#8876ae'), wall: M('#a89fbb'), wallB: M('#9b90b2'),
  wallC: M('#b6abc7'), rim: M('#6e5d96'), under: M('#4a3d70'), white: M('#e5dfee'),
  wood: M('#8b6242'), woodDark: M('#6d4b34'), purple: M('#6b4fa2'), moss: M('#6f8a5b'),
  leaf: M('#5f8f68'), poster: M('#b06a9a'), metal: M('#6b6680'),
  orange: M('#e8792f'), cyan: M('#48c8d8'), paper: M('#f0ecdf'),
};
const PLAIN = {
  grey: M('#d3d1db'), greyDark: M('#8b8996'), greyMid: M('#c1bfca'),
  color: M('#a99ac2'), colorDark: M('#5f4d85'), colorMid: M('#8d7aac'),
};
const ACCENTS = [M('#6fa8b8'), M('#c98ab4'), M('#d8a36a'), M('#7f8fbf'), M('#8fa86d')];

const deg = THREE.MathUtils.degToRad;
const P = (r, a, y = 0) => {
  const t = deg(a);
  return new THREE.Vector3(Math.sin(t) * r, y, -Math.cos(t) * r);
};
const faceCenter = (o) => { o.rotation.y = Math.atan2(-o.position.x, -o.position.z); return o; };

// ── 深化轮：局部上色的「颜色归属」──────────────────────────────────────
// 以前 ?tint=niel 只是在地上贴 13 个硬边紫色八边形（groundPatch），跟周围灰石板
// 没有任何过渡，看起来像泼了一块颜料。现在改成：把贴近该角落的地面石板 / 墙段
// 直接切成现成 color 版贴图（灰彩成对，贴图说明 §0.1），颜色由石板缝隙自然收边。
// 中心取「NPC 站位 + 该角落主要道具」之间，让摊位 / 纪录牌 / 工位那一片一起上色
// （坐标单点定义在 layout.js 的 CORNER_CENTERS，灯光也用它）。
const CORNER_FLOOR_R = 4.2;   // 地面石板上色半径
const CORNER_WALL_R = 7.2;    // 墙段更靠外，半径放大才能覆盖到贴墙道具
function cornerAt(x, z, radius) {
  let best = null, bd = radius;
  for (const [k, p] of Object.entries(CORNER_CENTERS)) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}

// ── 贴图绑定（729b788 / U1-02 §5.1：只用现成贴图分层，不另做材质）──────
// 旧版的程序化 CanvasTexture 白模、文字牌、篮球纹理、AI 贴图覆盖全部撤掉。
// 灰 / 彩成对材质由 textures.js 统一创建，reg() 的材质引用原地改写。
let DECAL = {};
let recordTime = '--:--';

function bindTextures() {
  DECAL = bindCh1Textures({ G, C });
}

// 纪录牌时间：blank 底图 + digit_atlas 图集（贴图说明 §2 / §3），灰彩各拼一张。
async function setRecordTime(text = '--:--') {
  const [grey, color] = await Promise.all([
    composeRecord('grey', text), composeRecord('color', text),
  ]);
  DECAL.record.map = grey; DECAL.record.needsUpdate = true;
  DECAL.recordC.map = color; DECAL.recordC.needsUpdate = true;
  recordTime = text;
  return recordTime;
}

function glowSprite(color, size, opacity = 0.42) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: t, color, transparent: true, opacity, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false,
  }));
  s.scale.set(size, size, 1);
  return s;
}

// 调试专用虚线圈：默认开场绝不调用；只由 main.js 在 ?npcdebug=1 时使用。
export function dashedCircle(x, z, radius, material, { n = 36, w = 0.07, y = 0.06, fill = 0.62 } = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    const seg = 2 * Math.PI * radius / n * fill;
    const d = new THREE.Mesh(new THREE.PlaneGeometry(seg, w), material);
    d.rotation.x = -Math.PI / 2; d.rotation.z = -a;
    d.position.set(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    d.renderOrder = 2; g.add(d);
  }
  return g;
}

// ── 通用陈设：板条箱 / 石墩 / 绿植（上色装饰用）──────────────────────
function leafBlade(mat, { length = 1, width = 1, bend = 0 } = {}) {
  const s = new THREE.Shape();
  s.moveTo(-0.045, 0);
  s.quadraticCurveTo(-0.115, 0.38, -0.03, 0.84);
  s.quadraticCurveTo(-0.012, 0.98, 0, 1.06);
  s.quadraticCurveTo(0.012, 0.98, 0.03, 0.84);
  s.quadraticCurveTo(0.115, 0.38, 0.045, 0);
  s.closePath();
  const leaf = extrude(s, 0.022, 0, mat, false);
  leaf.scale.set(width, length, 1);
  leaf.rotation.z = bend;
  leaf.castShadow = true; leaf.receiveShadow = true;
  return leaf;
}
function plant(x, z, { scale = 1, colored = true } = {}) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(scale);
  const pot = colored ? C.wood : G.wood;
  const dark = colored ? C.woodDark : G.woodDark;
  const soil = colored ? C.under : G.dark;
  g.add(rbox(0.66, 0.52, 0.66, dark, 0, 0.27, 0, 0.03));
  for (let i = 0; i < 3; i++) {
    const y = 0.11 + i * 0.17;
    g.add(rbox(0.7, 0.145, 0.045, pot, 0, y, 0.335, 0.012));
    g.add(rbox(0.7, 0.145, 0.045, pot, 0, y, -0.335, 0.012));
    g.add(rbox(0.045, 0.145, 0.7, pot, 0.335, y, 0, 0.012));
    g.add(rbox(0.045, 0.145, 0.7, pot, -0.335, y, 0, 0.012));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(rbox(0.075, 0.55, 0.075, dark, sx * 0.335, 0.28, sz * 0.335, 0.012));
  }
  g.add(rbox(0.76, 0.07, 0.76, dark, 0, 0.55, 0, 0.015));
  g.add(rbox(0.6, 0.03, 0.6, soil, 0, 0.585, 0, 0.01));
  const leafA = colored ? C.leaf : G.wallB;
  const leafB = colored ? C.moss : G.wallC;
  for (let i = 0; i < 8; i++) {
    const pivot = new THREE.Group(); pivot.rotation.y = i / 8 * Math.PI * 2 + 0.18;
    const leaf = leafBlade(i % 3 ? leafA : leafB, { length: 0.86 + (i % 3) * 0.13, width: 0.95 + (i % 2) * 0.16 });
    leaf.position.set(0, 0.58, 0.05); leaf.rotation.x = -0.48 - (i % 3) * 0.07;
    pivot.add(leaf); g.add(pivot);
  }
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group(); pivot.rotation.y = i / 4 * Math.PI * 2 + 0.6;
    const leaf = leafBlade(leafA, { length: 0.72 + (i % 2) * 0.1, width: 0.82 });
    leaf.position.set(0, 0.58, 0.02); leaf.rotation.x = -0.2;
    pivot.add(leaf); g.add(pivot);
  }
  return g;
}
function crate(x, z, y, s, colored = false, mats = null) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  // mats 传入时用贴图分层/stall/crate_{a,b,c}_{grey,color}_*（U1-02 §5.1）
  const board = mats?.board || (colored ? C.wood : G.wood);
  const frameMat = mats?.frame || (colored ? C.woodDark : G.woodDark);
  g.add(rbox(s * 0.93, s * 0.93, s * 0.93, frameMat, 0, s / 2, 0, 0.02));
  const planks = 4, gap = s * 0.035, ph = (s - gap * (planks - 1)) / planks;
  for (let i = 0; i < planks; i++) {
    const yy = ph / 2 + i * (ph + gap);
    for (const sz of [-1, 1]) g.add(rbox(s * 1.01, ph, 0.055, board, 0, yy, sz * (s / 2 - 0.005), 0.012));
    for (const sx of [-1, 1]) g.add(rbox(0.055, ph, s * 1.01, board, sx * (s / 2 - 0.005), yy, 0, 0.012));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(rbox(0.09, s, 0.09, frameMat, sx * (s / 2 - 0.04), s / 2, sz * (s / 2 - 0.04), 0.014));
  }
  g.add(rbox(s * 1.06, 0.075, s * 1.06, frameMat, 0, s - 0.015, 0, 0.015));
  g.add(rbox(s * 1.03, 0.055, s * 1.03, frameMat, 0, 0.03, 0, 0.012));
  for (const sign of [-1, 1]) {
    const brace = rbox(s * 1.22, 0.055, 0.045, frameMat, 0, s / 2, s / 2 + 0.035, 0.01);
    brace.rotation.z = sign * 0.72; g.add(brace);
  }
  g.rotation.y = ((x * 13 + z * 7) % 10) * 0.06;
  return g;
}
function blockStack(x, z, colored = false, seed = 1) {
  const g = new THREE.Group();
  const r = rng(seed);
  const mat = colored ? C.wallC : G.wallC, alt = colored ? C.wallB : G.wallB;
  const chip = colored ? PLAIN.colorMid : PLAIN.greyMid;
  g.add(rbox(1.42, 0.6, 1.08, mat, x - 0.12, 0.3, z, 0.1));
  g.add(rbox(0.72, 0.6, 0.92, alt, x + 0.92, 0.3, z + 0.14, 0.08));
  g.add(rbox(0.72, 0.68, 0.72, alt, x - 0.48, 0.94, z - 0.06, 0.07));
  g.add(rbox(0.52, 0.5, 0.52, mat, x + 0.9, 0.85, z + 0.14, 0.06));
  g.add(rbox(0.4, 0.4, 0.4, mat, x - 0.5, 1.46, z - 0.06, 0.05));
  g.add(rbox(0.3, 0.3, 0.3, alt, x + 0.42 + r() * 0.1, 0.9, z - 0.42, 0.04));
  g.add(stone(0.32, 0.24, 0.3, chip, x - 1.0, 0.13, z + 0.62, 0.06, seed * 3));
  g.add(stone(0.24, 0.18, 0.22, chip, x + 0.35, 0.1, z + 0.72, 0.05, seed * 7));
  return g;
}

// ── §3.4 道具 ──────────────────────────────────────────────────────────
// 每个 make* 返回 { group, parts }，parts 里的 mesh 由 buildCh1Room 统一 reg 到
// 对应角落，保证「默认灰、跟该角落一起上色」。
function makeHoop() {
  const g = new THREE.Group();
  const p = PROPS.hoop;
  g.position.set(p.x, 0, p.z);
  const parts = [];
  const board = rbox(1.62, 1.12, 0.1, G.wallC, 0, p.y, 0, 0.05);
  g.add(board); parts.push([board, G.wallC, C.paper]);
  const labelGrey = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.72), DECAL.hoopLabel);
  const labelColor = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.72), DECAL.hoopLabelC);
  for (const q of [labelGrey, labelColor]) { q.position.set(0, p.y + 0.1, 0.057); g.add(q); }
  // 无网篮筐：只有一个圈（TorusGeometry）+ 两块小托架
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.055, 8, 22), G.wallB);
  rim.rotation.x = Math.PI / 2; rim.position.set(0, p.y - 0.52, 0.42);
  g.add(rim); parts.push([rim, G.wallB, C.orange]);
  for (const sx of [-1, 1]) {
    const arm = rbox(0.07, 0.07, 0.42, G.wallB, sx * 0.24, p.y - 0.5, 0.2, 0.01);
    g.add(arm); parts.push([arm, G.wallB, C.orange]);
  }
  const inner = rbox(1.36, 0.86, 0.03, PLAIN.greyDark, 0, p.y + 0.1, 0.045, 0.01);
  g.add(inner); parts.push([inner, PLAIN.greyDark, C.purple]);
  return { group: g, parts, labelGrey, labelColor };
}
function makeBall() {
  const p = PROPS.ball;
  const geo = new THREE.SphereGeometry(p.r, 18, 14); // 球面等距圆柱 UV，配 basketball_*_albedo
  const ball = new THREE.Mesh(geo, DECAL.ball);
  ball.position.set(p.x, p.r + 0.01, p.z);
  ball.castShadow = true; ball.receiveShadow = true;
  return { mesh: ball, parts: [[ball, DECAL.ball, DECAL.ballC]], home: new THREE.Vector3(p.x, p.r + 0.01, p.z) };
}
function makeStall() {
  const g = new THREE.Group(); g.position.set(STALL.x, 0, STALL.z);
  const parts = [];
  const add = (o, gm, cm) => { parts.push([o, gm, cm]); g.add(o); return o; };
  // 柜台：框架 + 正面田字格嵌板 + 台沿 + 踢脚（v3 板条结构保留）
  add(rbox(3.05, 1.0, 0.84, G.woodDark, 0, 0.54, 0, 0.04), G.woodDark, C.woodDark);
  for (const px of [-0.78, 0.78]) for (const py of [0.32, 0.77]) {
    add(rbox(1.36, 0.4, 0.055, G.wood, px, py, 0.435, 0.02), G.wood, C.wood);
  }
  for (const py of [0.08, 0.56, 1.04]) add(rbox(3.15, 0.09, 0.9, G.woodDark, 0, py, 0, 0.02), G.woodDark, C.woodDark);
  for (const px of [-1.52, -0.02, 1.52]) add(rbox(0.1, 0.96, 0.9, G.woodDark, px, 0.56, 0, 0.02), G.woodDark, C.woodDark);
  add(rbox(3.22, 0.12, 0.98, G.woodDark, 0, 0.05, 0, 0.02), G.woodDark, C.woodDark);
  add(rbox(3.3, 0.12, 1.05, G.woodDark, 0, 1.11, 0, 0.04), G.woodDark, C.woodDark);
  for (const px of [-0.78, 0.78]) add(rbox(0.16, 0.06, 0.05, G.woodDark, px, 0.56, 0.48, 0.01), G.woodDark, C.woodDark);
  // 立柱 + 背板 + 两层货架
  for (const x of [-1.48, 1.48]) add(rbox(0.17, 2.65, 0.17, G.woodDark, x, 1.33, -0.52, 0.03), G.woodDark, C.woodDark);
  add(rbox(3.15, 0.15, 0.18, G.woodDark, 0, 2.6, -0.52, 0.03), G.woodDark, C.woodDark);
  add(rbox(3.0, 1.6, 0.12, G.wallB, 0, 1.7, -0.56, 0.04), G.wallB, C.woodDark);
  for (const y of [1.42, 2.05]) add(rbox(2.85, 0.1, 0.3, G.woodDark, 0, y, -0.38, 0.03), G.woodDark, C.woodDark);
  // 棚：灰版是几乎无条纹的浅灰布，彩版是紫白条纹（同一套 UV，成对切换）
  const canopyGrey = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.45), DECAL.awningGrey);
  const canopyColor = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.45), DECAL.awningColor);
  for (const q of [canopyGrey, canopyColor]) {
    q.rotation.x = -Math.PI / 2 + 0.2; q.position.set(0, 2.86, 0.2); q.castShadow = true; g.add(q);
  }
  const tri = new THREE.Shape();
  tri.moveTo(-0.2, 0); tri.lineTo(0.2, 0); tri.lineTo(0, -0.42); tri.closePath();
  const flaps = [];
  for (let i = 0; i < 8; i++) {
    const flap = extrude(tri, 0.02, 0, i % 4 === 3 ? G.wallB : G.white, false);
    flap.position.set(-1.4 + i * 0.4, 2.68, 0.88);
    g.add(flap);
    flaps.push([flap, i % 4 === 3 ? G.wallB : G.white, i % 4 === 3 ? C.purple : C.white]);
    parts.push(flaps[flaps.length - 1]);
  }
  // §3.4 柜台上两三只货箱（a 青 / b 橙 / c 紫，灰彩成对）+ 侧面价目牌
  const crateSets = [
    [DECAL.crateAGrey, DECAL.crateAColor],
    [DECAL.crateBGrey, DECAL.crateBColor],
    [DECAL.crateCGrey, DECAL.crateCColor],
  ];
  const crates = [[-0.95, 1.4, 0.42], [-0.35, 1.36, 0.34], [0.95, 1.42, 0.46]];
  crates.forEach(([x, y, s], i) => {
    const [gm, cm] = crateSets[i];
    const box = crate(0, 0, 0, s, false, { board: gm, frame: gm }); // 局部 group，手动挪进摊位
    box.position.set(x, y, 0.05);
    box.traverse((o) => { if (o.isMesh) parts.push([o, gm, cm]); });
    g.add(box);
  });
  const price = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), DECAL.price);
  const priceC = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.45), DECAL.priceC);
  for (const q of [price, priceC]) { q.position.set(1.62, 1.72, -0.32); q.rotation.y = 0.4; g.add(q); }
  faceCenter(g);
  return { group: g, parts, canopyGrey, canopyColor, price, priceC };
}
function makeCover() {
  // 盖布只盖柜台，不罩人（U1-02 22:40 决定）。掀布时整组上移 + 淡出。
  const g = new THREE.Group(); g.position.set(STALL.x, 0, STALL.z);
  const parts = [];
  const add = (o, gm, cm) => { parts.push([o, gm, cm]); g.add(o); return o; };
  // 盖布只有灰版（1-1 通关时被掀走，不会以彩色出现，贴图说明 §0/§7）
  add(rbox(3.24, 0.06, 1.02, DECAL.coverCloth, 0, 1.19, 0, 0.02), DECAL.coverCloth, DECAL.coverCloth);
  add(rbox(3.2, 0.92, 0.07, DECAL.coverCloth, 0, 0.74, 0.5, 0.02), DECAL.coverCloth, DECAL.coverCloth);
  for (let i = 0; i < 7; i++) {
    add(rbox(0.09, 0.86, 0.09, DECAL.coverCloth, -1.35 + i * 0.45, 0.72, 0.55, 0.01), DECAL.coverCloth, DECAL.coverCloth);
  }
  add(rbox(1.05, 0.85, 0.07, DECAL.coverCloth, 1.62, 0.72, 0.5, 0.02), DECAL.coverCloth, DECAL.coverCloth);
  faceCenter(g);
  return { group: g, parts };
}
function makeStool() {
  const g = new THREE.Group(); g.position.set(STOOL.x, 0, STOOL.z);
  const parts = [];
  const add = (o, gm, cm) => { parts.push([o, gm, cm]); g.add(o); return o; };
  add(rbox(0.66, 0.09, 0.66, G.wood, 0, 0.5, 0, 0.03), G.wood, C.wood);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    add(rbox(0.09, 0.48, 0.09, G.woodDark, sx * 0.26, 0.25, sz * 0.26, 0.015), G.woodDark, C.woodDark);
  }
  add(rbox(0.62, 0.06, 0.09, G.woodDark, 0, 0.2, 0, 0.01), G.woodDark, C.woodDark);
  g.rotation.y = 0.35;
  return { group: g, parts };
}
function makeStartLine() {
  // 起跑线是透明地面贴花（1024×64，两头渐隐），不是圈、不是箭头、无碰撞
  const g = new THREE.Group(); g.position.set(PROPS.startLine.x, 0.03, PROPS.startLine.z);
  const lineGrey = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.14), DECAL.startLineGrey);
  const lineColor = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.14), DECAL.startLineColor);
  for (const q of [lineGrey, lineColor]) {
    q.rotation.x = -Math.PI / 2; q.rotation.z = -0.42; q.renderOrder = 2; g.add(q);
  }
  return { group: g, parts: [], lineGrey, lineColor };
}
function makeRecordBoard() {
  const g = new THREE.Group(); g.position.set(PROPS.record.x, 0, PROPS.record.z);
  const parts = [];
  const add = (o, gm, cm) => { parts.push([o, gm, cm]); g.add(o); return o; };
  add(rbox(0.14, 1.9, 0.14, G.woodDark, 0, 0.95, 0, 0.02), G.woodDark, C.metal);
  add(rbox(0.7, 0.1, 0.5, G.woodDark, 0, 0.05, 0, 0.02), G.woodDark, C.metal);
  // 纪录牌底图是 1024×512（2:1），板面按比例做成横牌
  add(rbox(1.16, 0.62, 0.1, G.wallB, 0, 2.05, 0.02, 0.04), G.wallB, C.metal);
  const faceGrey = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), DECAL.record);
  const faceColor = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), DECAL.recordC);
  for (const q of [faceGrey, faceColor]) { q.position.set(0, 2.05, 0.078); g.add(q); }
  g.rotation.y = 1.15;
  return { group: g, parts, faceGrey, faceColor };
}
function makeDesk() {
  const g = new THREE.Group(); g.position.set(PROPS.desk.x, 0, PROPS.desk.z);
  const parts = [];
  const add = (o, gm, cm) => { parts.push([o, gm, cm]); g.add(o); return o; };
  // 工位桌木：贴图分层/kezi/desk_wood_{grey,color}_*
  add(rbox(1.68, 0.1, 0.86, DECAL.deskGrey, 0, 1.0, 0, 0.03), DECAL.deskGrey, DECAL.deskColor);
  for (const sx of [-1, 1]) add(rbox(0.12, 0.95, 0.8, DECAL.deskGrey, sx * 0.76, 0.5, 0, 0.02), DECAL.deskGrey, DECAL.deskColor);
  add(rbox(1.5, 0.62, 0.1, DECAL.deskGrey, 0, 0.66, -0.36, 0.02), DECAL.deskGrey, DECAL.deskColor);
  add(rbox(0.62, 0.72, 0.66, DECAL.deskGrey, 0.44, 0.4, 0.02, 0.03), DECAL.deskGrey, DECAL.deskColor);
  add(rbox(0.66, 0.05, 0.7, DECAL.deskGrey, 0.44, 0.78, 0.02, 0.01), DECAL.deskGrey, DECAL.deskColor);
  // 工牌（256×512 竖版）+ 挂绳
  const badge = rbox(0.2, 0.4, 0.025, DECAL.badgeGrey, 0.44, 0.56, 0.36, 0.01);
  g.add(badge); parts.push([badge, DECAL.badgeGrey, DECAL.badgeColor]);
  const lanyard = tube(new THREE.Vector3(0.44, 0.78, 0.36), new THREE.Vector3(0.44, 0.72, 0.36), 0.02, 0.02, DECAL.lanyardGrey, 6);
  g.add(lanyard); parts.push([lanyard, DECAL.lanyardGrey, DECAL.lanyardColor]);
  // 保温杯：圆柱 UV 用 thermos_*，杯盖纯色
  add(cyl(0.12, 0.12, 0.42, DECAL.thermosGrey, -0.55, 1.26, -0.16, 12), DECAL.thermosGrey, DECAL.thermosColor);
  add(cyl(0.14, 0.14, 0.07, G.woodDark, -0.55, 1.5, -0.16, 12), G.woodDark, C.metal);
  // 一摞文件：侧面用 file_stack_side_*，最上层加 file_stack_top_* 封面
  for (let i = 0; i < 4; i++) {
    const top = i === 3;
    const gm = top ? DECAL.fileTopGrey : DECAL.fileSideGrey;
    const cm = top ? DECAL.fileTopColor : DECAL.fileSideColor;
    add(rbox(0.52, 0.055, 0.38, gm, 0.05 + (i % 2) * 0.02, 1.08 + i * 0.06, -0.12, 0.008), gm, cm);
  }
  // 公章：圆柱 UV 用 stamp_*（上半手柄、下半印面）
  add(cyl(0.1, 0.12, 0.07, DECAL.stampGrey, 0.58, 1.1, -0.16, 10), DECAL.stampGrey, DECAL.stampColor);
  add(cyl(0.035, 0.035, 0.13, DECAL.stampGrey, 0.58, 1.2, -0.16, 8), DECAL.stampGrey, DECAL.stampColor);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), DECAL.stampGrey);
  knob.position.set(0.58, 1.3, -0.16); g.add(knob); parts.push([knob, DECAL.stampGrey, DECAL.stampColor]);
  // 桌上立牌：开放前「暂停办理」/ 开放后「窗口开放」，灰彩成对，由 applyMaterials 选材质
  add(rbox(0.52, 0.05, 0.16, G.woodDark, -0.12, 1.09, 0.24, 0.01), G.woodDark, C.metal);
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.24), DECAL.signPauseGrey);
  signFace.position.set(-0.12, 1.25, 0.24); g.add(signFace);
  g.rotation.y = -1.05;
  return { group: g, parts, signFace };
}
function makePullupBar() {
  const g = new THREE.Group(); g.position.set(PROPS.bar.x, 0, PROPS.bar.z);
  const parts = [];
  const add = (o, gm, cm) => { parts.push([o, gm, cm]); g.add(o); return o; };
  for (const sx of [-1, 1]) {
    add(rbox(0.16, 2.5, 0.16, DECAL.metalGrey, sx * 0.7, 1.25, 0, 0.02), DECAL.metalGrey, DECAL.metalColor);
    add(rbox(0.9, 0.12, 0.4, DECAL.metalGrey, sx * 0.7, 0.06, 0, 0.02), DECAL.metalGrey, DECAL.metalColor);
  }
  for (const y of [2.35, 1.72]) add(rbox(1.56, 0.1, 0.1, DECAL.metalGrey, 0, y, 0, 0.02), DECAL.metalGrey, DECAL.metalColor);
  g.rotation.y = -1.05;
  return { group: g, parts };
}
function makeCones() {
  const g = new THREE.Group();
  const p = PROPS.cones;
  const parts = [];
  const points = [];
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const x = p.x + Math.cos(a) * p.r, z = p.z + Math.sin(a) * p.r;
    points.push({ x, z });
    // 锥桶底座用纯色（贴图说明 §7），锥面用 cone_{grey,color}_albedo
    const base = rbox(0.34, 0.06, 0.34, G.wallB, x, 0.03, z, 0.02);
    g.add(base); parts.push([base, G.wallB, C.orange]);
    const cone = cyl(0.055, 0.15, 0.5, DECAL.coneGrey, x, 0.31, z, 10);
    g.add(cone); parts.push([cone, DECAL.coneGrey, DECAL.coneColor]);
    const stripe = cyl(0.105, 0.12, 0.07, G.white, x, 0.32, z, 10);
    g.add(stripe); parts.push([stripe, G.white, C.paper]);
  }
  return { group: g, parts, points, center: p };
}

// 上色装饰：藤蔓 / 苔藓 / 绿植 / 棋盘格贴片（默认灰盒一律不可见）
function makeVine(x, y, z) {
  const g = new THREE.Group();
  const stem = tube(new THREE.Vector3(x, y + 1.9, z - 0.4), new THREE.Vector3(x + 0.2, y, z), 0.4, 0.055, C.leaf, 20);
  g.add(stem);
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.44, 5), C.leaf);
    leaf.position.set(x + 0.2 + (i % 2) * 0.2, y + 0.3 + i * 0.3, z + (i % 2) * 0.16);
    leaf.rotation.z = (i % 2 ? 1 : -1) * 0.8; g.add(leaf);
  }
  return g;
}
// 深化轮诊断 ⑥：原来的 13 片硬边紫色八边形跟灰石板毫无过渡，像贴上去的色块。
// 现在地面变色交给石板本身（见 cornerAt / slab 的 key），这里只用现成苔藓贴花做
// 软边界过渡：越靠外越小越淡。仍是复用序章 moss 贴图（贴图说明 §6），不新增资源。
function groundPatch(cx, cz, seed) {
  const g = new THREE.Group();
  const r = rng(seed);
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 3.1;
    const fall = Math.max(0, 1 - d / 3.6);
    const rad = (0.28 + r() * 0.42) * (0.55 + fall * 0.7);
    const mat = DECAL.moss.clone();
    mat.opacity = 0.3 + fall * 0.4;
    const moss = new THREE.Mesh(new THREE.CircleGeometry(rad, 9), mat);
    moss.rotation.x = -Math.PI / 2; moss.rotation.z = r() * 3;
    moss.position.set(cx + Math.cos(a) * d, 0.028 + i * 0.0006, cz + Math.sin(a) * d);
    moss.receiveShadow = true; g.add(moss);
  }
  return g;
}

function makeDoor() {
  const g = new THREE.Group();
  const p = SPOTS.door; g.position.set(p.x, 0, p.z);
  g.rotation.y = Math.atan2(-p.x, -p.z);
  const greyFrame = new THREE.Group();
  // 默认：暗的空灰框，内面用 door/door_empty_grey_albedo.png，不发光
  const outer = frame(2.15, 4.25, 0.23, 0.42, 0.18, G.dark, 0.05);
  outer.position.y = 2.15; greyFrame.add(outer);
  greyFrame.add(rbox(1.66, 3.78, 0.09, PLAIN.greyDark, 0, 2.12, 0, 0.02));
  const emptyFace = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 3.78), DECAL.doorEmpty);
  emptyFace.position.set(0, 2.12, 0.055); greyFrame.add(emptyFace);
  greyFrame.add(rbox(0.13, 0.13, 0.08, G.deep, 0.58, 2.05, 0.09, 0.02));
  g.add(greyFrame);
  // ?tint=all：door_lit_color_albedo + emissive（贴图说明 §5）；地面光晕贴花刻意不放
  // （贴图说明 §0.6「如果担心被当成地上的圈可以不放」，U1-02 §5.1 要求地上不画圈）
  const newDoor = new THREE.Group(); newDoor.visible = false;
  newDoor.add(rbox(1.66, 3.78, 0.09, PLAIN.greyDark, 0, 2.12, 0, 0.02));
  const litFace = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 3.78), DECAL.doorLit);
  litFace.position.set(0, 2.12, 0.055); newDoor.add(litFace);
  const ring = frame(2.15, 4.25, 0.23, 0.42, 0.18, PLAIN.color, 0.05);
  ring.position.y = 2.15; newDoor.add(ring);
  const halo = glowSprite('#9fe8ff', 4.2, 0.28); halo.position.set(0, 2.1, 0.55); newDoor.add(halo);
  // 深化轮诊断 ⑤：原来 intensity 3.2 / distance 8 / decay 2 太弱，门只是自己亮，
  // 周围墙地面没有青色回光。放大到能真正照亮门口一片（灯挂在 newDoor 组内，
  // setCh2(all) 时随新门一起显示，默认灰盒状态完全不存在这盏灯）。
  const pl = new THREE.PointLight('#8fe4ff', 16, 13, 1.6); pl.position.set(0, 2.1, 1.1); newDoor.add(pl);
  g.add(newDoor);
  return { group: g, setCh2(on) { newDoor.visible = on; greyFrame.visible = !on; } };
}

// ── 主构建 ──────────────────────────────────────────────────────────────
export function buildCh1Room() {
  bindTextures();
  const group = new THREE.Group();
  const r = rng(23);
  const swap = [];                 // { o, gm, cm, key }
  const reg = (o, gm, cm, key = null) => { swap.push({ o, gm, cm, key }); return o; };
  const colliders = [];

  // 地面：Voronoi 石板（保留 UV，贴图生效）
  const floorGrey = M('#d8d6e1', { roughness: 1 });
  const floorColor = M('#6d5a96', { roughness: 1 });
  const under = cyl(R + 0.2, R + 0.2, 0.3, floorGrey, 0, -0.5, 0, 64);
  under.castShadow = false; reg(under, floorGrey, floorColor); group.add(under);
  const seeds = [];
  for (let k = 0; k < 14000 && seeds.length < 96; k++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * (R - 0.4);
    const p = new THREE.Vector2(Math.cos(a) * d, Math.sin(a) * d);
    if (seeds.every((q) => q.distanceTo(p) > 1.72)) seeds.push(p);
  }
  seeds.push(new THREE.Vector2(SPAWN.x, SPAWN.z));
  for (let i = seeds.length - 2; i >= 0; i--) if (seeds[i].distanceTo(seeds[seeds.length - 1]) < 2.1) seeds.splice(i, 1);
  const circle = [];
  for (let i = 0; i < 72; i++) { const a = i / 72 * Math.PI * 2; circle.push(new THREE.Vector2(Math.cos(a) * (R - 0.15), Math.sin(a) * (R - 0.15))); }
  const cells = seeds.map((s, i) => {
    let poly = circle.map((p) => p.clone());
    for (let j = 0; j < seeds.length && poly.length > 2; j++) {
      if (i === j) continue;
      const n = seeds[j].clone().sub(s), len = n.length();
      poly = clipPoly(poly, n, n.dot(s.clone().add(seeds[j]).multiplyScalar(0.5)) - 0.022 * len);
    }
    return poly;
  });
  const slab = (poly, gm, cm) => {
    poly = poly.filter((p, k) => p.distanceTo(poly[(k + 1) % poly.length]) > 0.05);
    if (poly.length < 3) return null;
    const c = poly.reduce((p, q) => p.add(q), new THREE.Vector2()).multiplyScalar(1 / poly.length);
    const loc = poly.map((p) => new THREE.Vector2(p.x - c.x, -(p.y - c.y)));
    const o = extrude(roundedPoly(loc, 0.14), 0.14, 0.03, gm, false);
    o.geometry.rotateX(-Math.PI / 2);
    o.position.set(c.x, -0.2 + (r() - 0.5) * 0.05, c.y);
    o.castShadow = false; o.receiveShadow = true;
    // 局部上色：这块石板归哪个角落就只跟着那个角落切 color 版；
    // 不在任何角落半径内的石板保持 key=null，只有 ?tint=all 才整间变色。
    reg(o, gm, cm, cornerAt(c.x, c.y, CORNER_FLOOR_R));
    return o;
  };
  cells.forEach((poly) => {
    if (poly.length < 3) return;
    const light = r() < 0.5;
    const o = slab(poly, light ? G.floor : G.floorB, light ? C.floor : C.floorB);
    if (o) group.add(o);
  });
  for (let k = 0; k < 28; k++) {
    const a = r() * 360, d = k < 18 ? R - 1.7 + r() * 1.2 : 2.5 + r() * 6;
    const p = P(d, a);
    group.add(rubble(0.07 + r() * 0.15, PLAIN.greyMid, p.x, 0.02, p.z, r() * 10));
  }

  // 圆台外沿：整圈大块方石 + 前沿向下阶梯
  for (let i = 0, n = 48; i < n; i++) {
    const a = i / n * 360 + (r() - 0.5) * 1.4;
    const p = P(R + 0.42, a);
    const h = 1.0 + r() * 0.55;
    const gm = i % 4 === 0 ? G.rim : G.wallB;
    const b = rbox(1.42, h, 1.15, gm, p.x, 0.34 - h / 2, p.z, 0.09);
    b.rotation.y = -deg(a);
    reg(b, gm, i % 3 ? C.rim : C.wallB); group.add(b);
  }
  for (let row = 0; row < 2; row++) {
    const n = 44 - row * 3, rad = R + 0.55 - row * 0.3, y = -0.95 - row * 0.62;
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) * 0.5) / n) * 360;
      const p = P(rad, a, y + (r() - 0.5) * 0.07);
      const gm = row === 1 ? G.dark : G.rim;
      const b = rbox(2 * Math.PI * rad / n * 1.05, 0.62, 1.25, gm, p.x, p.y, p.z, 0.09);
      b.rotation.y = -deg(a); reg(b, gm, row === 1 ? C.under : C.rim); group.add(b);
    }
  }
  const baseGeo = smooth(new THREE.CylinderGeometry(R - 0.3, R - 3.4, 3.2, 40, 4));
  group.add(mesh(baseGeo, PLAIN.greyDark, 0, -2.6, 0, false));

  // 前沿栏杆：粗方柱 + 圆管横杆
  const railMat = M('#f6f4fa'), railCm = M('#e8e0f2');
  for (let a = 108; a <= 252; a += 12) {
    const p = P(R - 0.18, a);
    const post = rbox(0.32, 1.05, 0.32, railMat, p.x, 0.45, p.z, 0.05);
    reg(post, railMat, railCm); group.add(post);
  }
  for (let a = 108; a < 252; a += 12) {
    const p0 = P(R - 0.18, a, 0.84), p1 = P(R - 0.18, a + 12, 0.84);
    const mid = p0.clone().add(p1).multiplyScalar(0.5);
    const dir = p1.clone().sub(p0).normalize();
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, p0.distanceTo(p1) + 0.06, 8), railMat);
    bar.position.copy(mid);
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    bar.castShadow = true; bar.receiveShadow = true;
    reg(bar, railMat, railCm); group.add(bar);
  }

  // 连续弧墙 + 中央高背板
  for (let a = -112; a <= 112; a += 7.5) {
    if (a > 42 && a < 73) continue; // 门框开口
    const k = Math.abs(a) / 112;
    const h = 3.35 + (1 - k) * 0.95 + (r() - 0.5) * 0.35;
    const p = P(R + 0.18 + (r() - 0.5) * 0.08, a);
    const w = 2 * Math.PI * (R + 0.18) / 48 * 1.04;
    const gm = r() < 0.32 ? G.wallB : G.wall;
    const b = rbox(w, h, 1.02, gm, p.x, h / 2, p.z, 0.09);
    b.rotation.y = -deg(a) + (r() - 0.5) * 0.03;
    // 墙段按方位归到最近的角落：?tint=zhang 时左后那一片石墙跟着摊位一起上色，
    // 而不是整间房换光（诊断 ⑩）。
    const ck = cornerAt(p.x, p.z, CORNER_WALL_R);
    reg(b, gm, r() < 0.4 ? C.wallB : C.wall, ck); group.add(b);
    if (r() < 0.55) {
      const cap = rbox(w * 1.04, 0.28, 1.1, G.wallC, p.x, h + 0.09, p.z, 0.08);
      cap.rotation.y = b.rotation.y; reg(cap, G.wallC, C.wallC, ck); group.add(cap);
    }
  }
  const backKey = cornerAt(0, -(R + 0.16), CORNER_WALL_R); // 中央高背板归尼尔区
  const back = rbox(3.7, 5.25, 0.92, G.wall, 0, 2.62, -(R + 0.16), 0.16);
  reg(back, G.wall, C.wall, backKey); group.add(back);
  const backCap = rbox(3.82, 0.16, 0.98, G.wall, 0, 5.28, -(R + 0.16), 0.07);
  reg(backCap, G.wall, C.wall, backKey); group.add(backCap);

  // 墙面小方块像素群：灰盒也保留（浅灰），上色后变彩色点缀
  const pixGroups = [
    { a: -70, y: 2.1, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] },
    { a: 14, y: 2.0, cells: [[0, 0], [0, 1], [1, 1], [1, 2]] },
    { a: 96, y: 2.3, cells: [[0, 0], [1, 0], [2, 0], [1, 1]] },
  ];
  pixGroups.forEach((gr, gi) => {
    gr.cells.forEach(([cx, cy], ci) => {
      const a = gr.a + cx * 3.1;
      const p = P(R - 0.6, a, gr.y + cy * 0.33);
      const gm = gi === 1 ? G.wallC : G.panel;
      const q = rbox(0.31, 0.31, 0.08, gm, p.x, p.y, p.z, 0.02);
      q.rotation.y = -deg(a);
      reg(q, gm, ACCENTS[(gi + ci) % ACCENTS.length], cornerAt(p.x, p.z, CORNER_WALL_R));
      group.add(q);
    });
  });
  // 棋盘格贴片 / 海报 / 吊灯 / 街机 / 长椅：贴图说明 §7 明确「不做」，全部撤掉。

  // 悬浮扁板
  const floaters = [];
  for (let i = 0; i < 8; i++) {
    const a = -116 + i * (232 / 7) + (r() - 0.5) * 9;
    const d = R + 0.85 + r() * 1.7;
    const p = P(d, a, 4.9 + r() * 1.7);
    const s = 0.7 + r() * 0.5;
    const q = rbox(s, s, 0.14, G.white, p.x, p.y, p.z, 0.03);
    q.rotation.set((r() - 0.5) * 0.5, (r() - 0.5) * 1.4, (r() - 0.5) * 0.5);
    group.add(q);
    floaters.push({ o: q, home: p.clone(), ph: r() * 6 });
  }

  // 尼尔左侧一组错位石墩（新版灰盒参考图里只有这一组，右侧留空给门/工位）
  const stack = blockStack(-2.6, -6.5, false, 5);
  stack.traverse((o) => {
    if (!o.isMesh) return;
    const gm = o.material;
    const cm = gm === G.wallC ? C.wallC : gm === G.wallB ? C.wallB : PLAIN.colorMid;
    reg(o, gm, cm, 'niel');
  });
  group.add(stack);
  colliders.push({ x: -2.6, z: -6.5, r: 1.05, name: '石墩' });

  // ── §3.4 四角道具：默认全部灰，按角落 key 一起上色 ──
  // 角落中心统一取 layout.js 的 CORNER_CENTERS（石板 / 墙段 / 苔藓 / 补光共用）
  const extras = { niel: new THREE.Group(), zhang: new THREE.Group(), zwhy: new THREE.Group(), kezi: new THREE.Group() };
  const patches = {};
  const propHandles = {};

  // 尼尔：篮板 / 无网篮筐 / 篮球
  const hoop = makeHoop(); group.add(hoop.group);
  for (const [o, gm, cm] of hoop.parts) reg(o, gm, cm, 'niel');
  propHandles.hoop = hoop;
  const ball = makeBall(); group.add(ball.mesh);
  for (const [o, gm, cm] of ball.parts) reg(o, gm, cm, 'niel');
  propHandles.ball = ball;
  colliders.push({ x: PROPS.hoop.x, z: PROPS.hoop.z, r: 0.32, name: '篮筐支架' });

  // 老张：摊位 / 小凳 / 盖布（盖布按 open 显隐）
  const stall = makeStall(); group.add(stall.group);
  for (const [o, gm, cm] of stall.parts) reg(o, gm, cm, 'zhang');
  propHandles.stall = stall;
  const stool = makeStool(); group.add(stool.group);
  for (const [o, gm, cm] of stool.parts) reg(o, gm, cm, 'zhang');
  const cover = makeCover(); group.add(cover.group);
  for (const [o, gm, cm] of cover.parts) reg(o, gm, cm, 'zhang');
  propHandles.cover = cover;
  colliders.push({ x: STALL.x, z: STALL.z, r: 1.6, name: '老张柜台' });
  colliders.push({ x: STOOL.x, z: STOOL.z, r: 0.42, name: '小凳' });

  // zwhy：起跑线（无碰撞）+ 纪录牌
  const startLine = makeStartLine(); group.add(startLine.group);
  for (const [o, gm, cm] of startLine.parts) reg(o, gm, cm, 'zwhy');
  const record = makeRecordBoard(); group.add(record.group);
  for (const [o, gm, cm] of record.parts) reg(o, gm, cm, 'zwhy');
  propHandles.record = record;
  colliders.push({ x: PROPS.record.x, z: PROPS.record.z, r: 0.45, name: '纪录牌' });

  // 稞子哥：工位 / 单杠 / 四个锥桶
  const desk = makeDesk(); group.add(desk.group);
  for (const [o, gm, cm] of desk.parts) reg(o, gm, cm, 'kezi');
  const bar = makePullupBar(); group.add(bar.group);
  for (const [o, gm, cm] of bar.parts) reg(o, gm, cm, 'kezi');
  const cones = makeCones(); group.add(cones.group);
  for (const [o, gm, cm] of cones.parts) reg(o, gm, cm, 'kezi');
  propHandles.cones = cones;
  propHandles.desk = desk;
  colliders.push({ x: PROPS.desk.x, z: PROPS.desk.z, r: 0.85, name: '工位' });
  colliders.push({ x: PROPS.bar.x, z: PROPS.bar.z, r: 0.55, name: '单杠' });
  for (const p of cones.points) colliders.push({ x: p.x, z: p.z, r: 0.22, name: '锥桶' });

  // 各角落「只在上色时出现」的装饰
  extras.niel.add(makeVine(SPOTS.door.x - 1.4, 2.9, SPOTS.door.z - 0.5));
  extras.niel.add(plant(SPOTS.neil.x - 3.1, SPOTS.neil.z + 0.5, { scale: 0.8 }));
  extras.zhang.add(plant(STALL.x + 1.9, STALL.z + 2.2, { scale: 0.9 }));
  extras.zwhy.add(plant(SPOTS.zwhy.x + 0.4, SPOTS.zwhy.z + 1.7, { scale: 0.9 }));
  extras.kezi.add(plant(SPOTS.kezi.x + 1.0, SPOTS.kezi.z + 2.3, { scale: 0.8 }));
  for (const k of Object.keys(extras)) {
    extras[k].visible = false; group.add(extras[k]);
    patches[k] = groundPatch(CORNER_CENTERS[k].x, CORNER_CENTERS[k].z, 71 + k.length * 13);
    patches[k].visible = false; group.add(patches[k]);
  }
  // 整间上色才有的全局苔藓（沿外圈 / 墙根，中央留白）
  const globalDecor = new THREE.Group(); globalDecor.visible = false;
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2 + (r() - 0.5) * 0.45;
    const d = 7.4 + r() * 1.8;
    const moss = new THREE.Mesh(new THREE.CircleGeometry(0.22 + r() * 0.4, 7), DECAL.moss);
    moss.rotation.x = -Math.PI / 2; moss.rotation.z = r() * 3;
    moss.position.set(Math.cos(a) * d, 0.026, Math.sin(a) * d); globalDecor.add(moss);
  }
  group.add(globalDecor);

  const door = makeDoor(); group.add(door.group);
  colliders.push({ x: SPOTS.door.x, z: SPOTS.door.z, r: 1.15, name: '灰门框' });

  // 通道两侧 1.5m 内不得放大件杂物：把命中项暴露出来供验收核对
  const corridorWarnings = colliders
    .filter((c) => c.r >= 0.5 && corridorDistance(c.x, c.z) < CORRIDOR_HALF)
    // 通道终点本身（灰门框）是玩家要走到的目标，不是「杂物」，不算侵入通道
    .filter((c) => Math.hypot(c.x - SPOTS.door.x, c.z - SPOTS.door.z) > 0.6)
    .map((c) => ({ name: c.name, x: c.x, z: c.z, d: +corridorDistance(c.x, c.z).toFixed(2) }));

  let tintState = { corners: new Set(), all: false };
  let openState = new Set(['neil']);
  let coverLift = -1;          // -1 = 未开始，0..1 = 掀布动画进度，2 = 已掀走
  let ballMode = 'ground';     // ground | dribble | shot
  let ballPhase = 0;

  function applyMaterials() {
    const { all, corners } = tintState;
    for (const s of swap) {
      const on = s.key ? (all || corners.has(s.key)) : all;
      s.o.material = on ? s.cm : s.gm;
    }
    globalDecor.visible = all;
    for (const k of Object.keys(extras)) {
      const on = all || corners.has(k);
      extras[k].visible = on;
      patches[k].visible = !all && corners.has(k);
    }
    // 灰 / 彩成对贴图面：按角落 / 整间切换（贴图说明 §0.1）
    const setPair = (a, b, on) => { a.visible = !on; b.visible = on; };
    setPair(hoop.labelGrey, hoop.labelColor, all || corners.has('niel'));
    setPair(stall.canopyGrey, stall.canopyColor, all || corners.has('zhang'));
    setPair(stall.price, stall.priceC, all || corners.has('zhang'));
    setPair(record.faceGrey, record.faceColor, all || corners.has('zwhy'));
    setPair(startLine.lineGrey, startLine.lineColor, all || corners.has('zwhy'));
    const keziColored = all || corners.has('kezi');
    const keziOpen = openState.has('kezi');
    desk.signFace.material = keziOpen
      ? (keziColored ? DECAL.signOpenColor : DECAL.signOpenGrey)
      : (keziColored ? DECAL.signPauseColor : DECAL.signPauseGrey);
    door.setCh2(all);
    // 盖布只由掀布动画控制可见性：setOpen() 触发 liftCover() 后仍要能看见掀布过程
    cover.group.visible = coverLift < 1;
  }

  function setTint(list) {
    const cornersOn = new Set();
    let all = false;
    for (const raw of list) {
      if (raw === 'all') { all = true; continue; }
      if (['niel', 'zhang', 'zwhy', 'kezi'].includes(raw)) cornersOn.add(raw);
    }
    if (all) for (const k of Object.keys(extras)) cornersOn.add(k);
    tintState = { corners: cornersOn, all };
    applyMaterials();
    return tintState;
  }
  function setOpen(ids) {
    const prev = openState.has('zhang');
    openState = new Set(ids);
    if (!prev && openState.has('zhang')) liftCover();
    applyMaterials();
    return [...openState];
  }
  function liftCover() {
    if (coverLift >= 0) return; // -1 = 未开始；只播一次掀布
    coverLift = 0;
    cover.group.visible = true;
  }
  function setBallMode(mode) { ballMode = mode; if (mode === 'ground') ball.mesh.position.copy(ball.home); }
  function update(t, dt = 0.016) {
    for (const f of floaters) {
      f.o.position.y = f.home.y + Math.sin(t * 0.5 + f.ph) * 0.18;
      f.o.rotation.y = t * 0.12 + f.ph;
    }
    // 掀布：整组上移 + 侧翻 + 缩小，1 秒后隐藏
    if (coverLift >= 0 && coverLift < 1) {
      cover.group.visible = true;
      coverLift = Math.min(1, coverLift + dt / 1.0);
      const e = coverLift * coverLift * (3 - 2 * coverLift);
      cover.group.position.y = e * 1.9;
      cover.group.rotation.z = e * 0.5;
      cover.group.scale.setScalar(1 - e * 0.35);
    } else if (coverLift === 1) {
      coverLift = 2; cover.group.visible = false;
    }
    // 篮球：运球时在尼尔手边上下弹；投篮时抛物线飞向篮筐再滚回脚边
    ballPhase += dt;
    const p = PROPS.ball, n = SPOTS.neil;
    if (ballMode === 'dribble') {
      ball.mesh.position.set(n.x + 0.62, 0.26 + Math.abs(Math.sin(ballPhase * 7)) * 0.62, n.z + 0.28);
      ball.mesh.rotation.x += dt * 6;
    } else if (ballMode === 'shot') {
      const k = Math.min(1, ballPhase / 1.5);
      const hx = PROPS.hoop.x, hz = PROPS.hoop.z + 0.42, hy = PROPS.hoop.y - 0.5;
      ball.mesh.position.set(
        p.x + (hx - p.x) * k,
        p.r + 0.01 + (hy - p.r) * k + Math.sin(k * Math.PI) * 1.5,
        p.z + (hz - p.z) * k,
      );
      ball.mesh.rotation.x += dt * 9;
    } else if (ball.mesh.position.distanceTo(ball.home) > 0.01) {
      ball.mesh.position.lerp(ball.home, Math.min(1, dt * 4));
    }
  }

  // 贴图加载状态供 CDP 验收：ok = 成功张数，failed = 404 文件名列表
  let textureStatus = { ok: 0, failed: [] };
  const ready = texturesReady.then((s) => { textureStatus = s; return s; });

  return {
    group, colliders, spots: SPOTS, door, setTint, setOpen, setBallMode, liftCover,
    setRecordTime, props: propHandles, corridorWarnings,
    texturesReady: ready,
    get tint() { return tintState; },
    get open() { return [...openState]; },
    get textures() { return { ...textureStatus, failed: [...textureStatus.failed] }; },
    get ballMode() { return ballMode; },
    get recordTime() { return recordTime; },
    get coverLift() { return coverLift; },
    update,
  };
}
