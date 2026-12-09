// 第一章房间 · 现成贴图分层加载器（U1-02 §5.1 / 729b788）。
//
// 硬要求：道具、地面、门框、头顶气泡全部用 art/reference/第一章房间/贴图分层/ 的现成
// 贴图，不另做材质。运行时副本由 `npm run sync:ch1tex`（predev / prebuild）同步到
// game/public/textures/ch1/，不提交进 Git。
//
// 约定照 art/reference/第一章房间/贴图分层/贴图说明.md：
//   - 命名 <部件>_<grey|color>_<albedo|normal|roughness|emissive|decal>.png
//   - albedo / emissive 按 sRGB，normal / roughness 按线性（同 game/src/s4/materials.js）
//   - 灰、彩成对：开场全 grey，某角落上色时整组换 color；盖布只有灰版，新门只有彩版
//   - flipY：序章 tex() 用 ImageBitmapLoader(imageOrientation:'flipY') + t.flipY=false，
//     净效果与 TextureLoader 默认 flipY=true 一致（图片正立），这里沿用默认值
//   - 纪录牌数字图集 512×256、格 64×128、8×2、顺序 "0123456789:-"
import * as THREE from 'three';

const ROOT = (import.meta.env?.BASE_URL || './') + 'textures/ch1/';
const MOSS_ROOT = (import.meta.env?.BASE_URL || './') + 'tex/moss/'; // 贴图说明 §6 复用序章苔藓
export const ch1TexUrl = (rel) => ROOT + rel;
export const BUBBLE_ICON_URL = (name) => ROOT + `ui_bubble/icon_${name}_128.png`;

const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);
const status = { ok: 0, failed: [] };
manager.onError = (url) => {
  const n = String(url).split('/').pop();
  if (!status.failed.includes(n)) status.failed.push(n);
};

let settle;
let settled = false;
const finish = () => { if (!settled) { settled = true; settle(status); } };
manager.onLoad = finish;
// 兜底：图片全 404 / LoadingManager 未触发时也不能让验收流程挂死
setTimeout(finish, 15000);
export const texturesReady = new Promise((res) => { settle = res; });

/** 读一张贴图。repeat 为 [u,v] 时开启 RepeatWrapping，无缝平铺图用。 */
function read(file, { srgb = false, repeat = null, wrap = false } = {}) {
  const t = loader.load(
    ROOT + file,
    () => { status.ok++; },
    undefined,
    () => { if (!status.failed.includes(file)) status.failed.push(file); },
  );
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  if (repeat || wrap) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
  } else t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
function readRaw(url, o = {}) {
  const t = loader.load(url, () => { status.ok++; }, undefined, () => {
    const n = String(url).split('/').pop();
    if (!status.failed.includes(n)) status.failed.push(n);
  });
  t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const albedo = (dir, name, tone, o = {}) => read(`${dir}/${name}_${tone}_albedo.png`, { srgb: true, ...o });
const dataMap = (dir, name, tone, kind, o = {}) => read(`${dir}/${name}_${tone}_${kind}.png`, o);

/** PBR 三件套（有 normal/roughness 的部件才用）。 */
function std(dir, name, tone, { repeat = null, color = '#ffffff', ...extra } = {}) {
  return new THREE.MeshStandardMaterial({
    map: albedo(dir, name, tone, { repeat }),
    normalMap: dataMap(dir, name, tone, 'normal', { repeat }),
    roughnessMap: dataMap(dir, name, tone, 'roughness', { repeat }),
    color, roughness: 1, metalness: 0, ...extra,
  });
}
/**
 * 只有 albedo 的面。牌面 / 文字牌保持 MeshBasicMaterial（不吃光，保证字可读）；
 * 立体小道具（球 / 锥桶 / 保温杯 / 印章 / 金属单杠）用 lit:true 走 Standard ——
 * 仍然只用同一张现成 albedo，不新增任何贴图或材质资源（§5.1「不另做材质」），
 * 目的只是让它们参与布光、和石头/木头拉开材质层次（深化轮诊断 ③）。
 */
function basic(dir, name, tone, { color = '#ffffff', lit = false, ...extra } = {}) {
  const map = albedo(dir, name, tone);
  if (lit) return new THREE.MeshStandardMaterial({
    map, color, roughness: 0.7, metalness: 0, ...extra,
  });
  return new THREE.MeshBasicMaterial({ map, color, ...extra });
}
/** 带 alpha 的透明贴花（起跑线 / 苔藓）。 */
function decal(file, { external = false, ...extra } = {}) {
  const map = external ? readRaw(external, { srgb: true }) : read(file, { srgb: true });
  return new THREE.MeshBasicMaterial({
    map, color: '#ffffff', transparent: true, depthWrite: false,
    side: THREE.DoubleSide, ...extra,
  });
}

/**
 * 把现成贴图绑到 room.js 的灰盒 / 上色材质集合上（原地改材质，reg() 的引用保持有效）。
 * 返回 DECAL：所有牌面、贴花、门面、道具面的灰/彩成对材质。
 */
export function bindCh1Textures({ G, C }) {
  const assign = (mat, dir, name, tone, {
    color = '#ffffff', repeat = null, pbr = true, roughness = 1, metalness = 0,
  } = {}) => {
    mat.map = albedo(dir, name, tone, { repeat });
    if (pbr) {
      mat.normalMap = dataMap(dir, name, tone, 'normal', { repeat });
      mat.roughnessMap = dataMap(dir, name, tone, 'roughness', { repeat });
      // 深化轮诊断 ①：room.js 的 M() 默认 flatShading:true，three.js 在 FLAT_SHADED
      // 分支会跳过 USE_NORMALMAP —— 这批贴图的 normal 一张都没生效，表面只剩 albedo
      // 平涂，正是「纯色填充感」的技术根因。绑定了法线的材质必须关掉 flatShading。
      mat.flatShading = false;
    }
    mat.color.set(color);
    mat.roughness = roughness;   // 与 roughnessMap 相乘；按材质族分层
    mat.metalness = metalness;
    mat.needsUpdate = true;
    return mat;
  };

  // 地面：floor_flagstone 无缝平铺，沿用旧版 0.38 的 UV 尺度
  const FLOOR = [0.38, 0.38];
  assign(G.floor, 'floor', 'floor_flagstone', 'grey', { repeat: FLOOR, roughness: 0.94 });
  assign(G.floorB, 'floor', 'floor_flagstone', 'grey', { repeat: FLOOR, color: '#eceaf2', roughness: 0.94 });
  assign(C.floor, 'floor', 'floor_flagstone', 'color', { repeat: FLOOR, roughness: 0.9 });
  // 深化轮诊断 ②：彩版 albedo 本身已带完整紫/青色相与石板明暗，再乘一层紫
  // (#e9e2f5) 会把对比压平、整间糊成同一片淡紫。这里改成只保留极轻的中性明度差。
  assign(C.floorB, 'floor', 'floor_flagstone', 'color', { repeat: FLOOR, color: '#f1eff6', roughness: 0.9 });

  // 墙面：整圈石砌，灰盒 / 上色各一套
  // 灰版乘色一个字不改，保证「默认全灰盒」截图与深化前逐像素一致。
  const wallGrey = {
    wall: '#ffffff', wallB: '#f1eff6', wallC: '#ffffff', rim: '#fbf9ff',
    dark: '#dcdae4', white: '#ffffff', cube: '#ffffff', panel: '#e4e2ea',
  };
  for (const [key, tint] of Object.entries(wallGrey)) assign(G[key], 'wall', 'wall_stone', 'grey', { color: tint });
  // 彩版同样只做行间明度差，不再二次乘紫（诊断 ②）。
  const wallColor = {
    wall: '#ffffff', wallB: '#f0eef5', wallC: '#ffffff', rim: '#f3f1f7', white: '#ffffff',
  };
  for (const [key, tint] of Object.entries(wallColor)) {
    assign(C[key], 'wall', 'wall_stone', 'color', { color: tint, roughness: 1 });
  }

  // 木质：摊位 / 小凳 / 货箱共用 stall_wood；工位另用 desk_wood。
  // 木材 roughness 比石头低，暖主光下会有一层柔和高光，与石地/石墙拉开层次（诊断 ③）。
  assign(G.wood, 'stall', 'stall_wood', 'grey', { color: '#f0eef4', roughness: 0.76 });
  assign(G.woodDark, 'stall', 'stall_wood', 'grey', { color: '#d7d5df', roughness: 0.76 });
  assign(C.wood, 'stall', 'stall_wood', 'color', { roughness: 0.72 });
  assign(C.woodDark, 'stall', 'stall_wood', 'color', { color: '#e3dac9', roughness: 0.72 });

  const SIDE = THREE.DoubleSide;
  const D = {
    // 贴图说明 §6：苔藓团块贴花复用序章 moss/moss_patch_1_albedo.png
    moss: decal('', { external: MOSS_ROOT + 'moss_patch_1_albedo.png', opacity: 0.92 }),

    // 老张摊位（布料最哑光，木箱居中，仍只用现成贴图）
    awningGrey: std('stall', 'awning_stripe', 'grey', { side: SIDE, roughness: 0.95 }),
    awningColor: std('stall', 'awning_stripe', 'color', { side: SIDE, roughness: 0.95 }),
    coverCloth: std('stall', 'cover_cloth', 'grey', { side: SIDE, roughness: 1 }),
    crateAGrey: std('stall', 'crate_a', 'grey', { roughness: 0.82 }), crateAColor: std('stall', 'crate_a', 'color', { roughness: 0.82 }),
    crateBGrey: std('stall', 'crate_b', 'grey', { roughness: 0.82 }), crateBColor: std('stall', 'crate_b', 'color', { roughness: 0.82 }),
    crateCGrey: std('stall', 'crate_c', 'grey', { roughness: 0.82 }), crateCColor: std('stall', 'crate_c', 'color', { roughness: 0.82 }),
    price: basic('stall', 'price_board', 'grey', { side: SIDE }),
    priceC: basic('stall', 'price_board', 'color', { side: SIDE }),

    // 尼尔篮筐 / 篮球（球是立体件，改 lit 让它参与布光）
    hoopLabel: basic('hoop', 'backboard', 'grey', { side: SIDE }),
    hoopLabelC: basic('hoop', 'backboard', 'color', { side: SIDE }),
    ball: basic('hoop', 'basketball', 'grey', { lit: true, roughness: 0.78 }),
    ballC: basic('hoop', 'basketball', 'color', { lit: true, roughness: 0.78 }),

    // zwhy 起跑线 / 纪录牌
    startLineGrey: decal('zwhy/start_line_grey_decal.png'),
    startLineColor: decal('zwhy/start_line_color_decal.png'),
    record: basic('zwhy', 'record_board_dash', 'grey', { side: SIDE }),
    recordC: basic('zwhy', 'record_board_dash', 'color', { side: SIDE }),

    // 稞子哥工位：桌面木 / 保温杯 / 印章 / 金属单杠 / 锥桶是立体件，走 lit 参与布光；
    // 证件、挂绳、文件、指示牌是文字/平面牌，继续 basic 保证可读。
    deskGrey: std('kezi', 'desk_wood', 'grey', { roughness: 0.74 }),
    deskColor: std('kezi', 'desk_wood', 'color', { roughness: 0.7 }),
    thermosGrey: basic('kezi', 'thermos', 'grey', { lit: true, roughness: 0.42, metalness: 0.5 }),
    thermosColor: basic('kezi', 'thermos', 'color', { lit: true, roughness: 0.42, metalness: 0.5 }),
    badgeGrey: basic('kezi', 'badge', 'grey', { side: SIDE }), badgeColor: basic('kezi', 'badge', 'color', { side: SIDE }),
    lanyardGrey: basic('kezi', 'lanyard', 'grey'), lanyardColor: basic('kezi', 'lanyard', 'color'),
    fileSideGrey: basic('kezi', 'file_stack_side', 'grey'), fileSideColor: basic('kezi', 'file_stack_side', 'color'),
    fileTopGrey: basic('kezi', 'file_stack_top', 'grey'), fileTopColor: basic('kezi', 'file_stack_top', 'color'),
    stampGrey: basic('kezi', 'stamp', 'grey', { lit: true, roughness: 0.66 }),
    stampColor: basic('kezi', 'stamp', 'color', { lit: true, roughness: 0.66 }),
    metalGrey: basic('kezi', 'pullup_bar_metal', 'grey', { lit: true, roughness: 0.4, metalness: 0.55 }),
    metalColor: basic('kezi', 'pullup_bar_metal', 'color', { lit: true, roughness: 0.4, metalness: 0.55 }),
    coneGrey: basic('kezi', 'cone', 'grey', { lit: true, roughness: 0.72 }),
    coneColor: basic('kezi', 'cone', 'color', { lit: true, roughness: 0.72 }),
    signPauseGrey: basic('kezi', 'sign_pause', 'grey', { side: SIDE }),
    signPauseColor: basic('kezi', 'sign_pause', 'color', { side: SIDE }),
    signOpenGrey: basic('kezi', 'sign_open', 'grey', { side: SIDE }),
    signOpenColor: basic('kezi', 'sign_open', 'color', { side: SIDE }),

    // 右后方门框：默认暗空灰面（不发光）；?tint=all 才换发光新门
    doorEmpty: basic('door', 'door_empty', 'grey', { side: SIDE }),
  };
  // 深化轮诊断 ⑤：原来 toneMapped:false + emissiveIntensity 1.35 让门面直接过曝成
  // 一整块纯白青色，丢掉了贴图里的渐变。改回参与 ACES 色调映射，保留从上到下的
  // 亮度层次；实际「亮起来」交给 main.js 新增的门青点光照亮周围墙地面。
  D.doorLit = new THREE.MeshStandardMaterial({
    map: albedo('door', 'door_lit', 'color'),
    emissiveMap: read('door/door_lit_color_emissive.png', { srgb: true }),
    emissive: '#ffffff', emissiveIntensity: 1.0, color: '#ffffff',
    roughness: 0.6, metalness: 0.05, side: SIDE, toneMapped: true,
  });
  return D;
}

const DIGITS = '0123456789:-';
function loadImage(url) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error(`图片加载失败: ${url}`));
    img.src = url;
  });
}

/**
 * 纪录牌时间：用 record_board_blank_* 底图 + digit_atlas_* 图集拼出 CanvasTexture。
 * 贴图说明 §2 / §3：格子 64×128、8 列 × 2 行、顺序 "0123456789:-"；
 * 5 个字符从 x=600 起每格 64px、字高 128、起点 y=252；画在 1024×512 板上。
 */
export async function composeRecord(tone, time = '--:--') {
  const [board, atlas] = await Promise.all([
    loadImage(ch1TexUrl(`zwhy/record_board_blank_${tone}_albedo.png`)),
    loadImage(ch1TexUrl(`zwhy/digit_atlas_${tone}.png`)),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 512;
  const g = canvas.getContext('2d');
  g.drawImage(board, 0, 0, 1024, 512);
  const chars = String(time).slice(0, 5).padEnd(5, '-');
  let x = 600;
  for (const ch of chars) {
    const i = DIGITS.indexOf(ch);
    if (i >= 0) g.drawImage(atlas, (i % 8) * 64, Math.floor(i / 8) * 128, 64, 128, x, 252, 64, 128);
    x += 64;
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
