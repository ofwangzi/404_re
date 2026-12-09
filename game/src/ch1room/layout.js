// U1-01 / U1-02 第一章房间：摆放数据（单位米，x 向右，z 朝镜头，原点 = 平台中心）
// 房间体量 / 镜头 / 操控数值全部抄序章初始房间（game/src/main.js + room/layout.js）。
// U1-02 §3.2 / §3.4 的活动圈与道具坐标集中在这里，方便关卡侧改数值。
export const R = 10;                     // 同序章 L.R
export const SPAWN = { x: -0.5, z: 1.5 }; // 同序章 L.hero；地面不画出生圈
export const INTERACT_R = 3.4;           // U1-01 §2.2.1
export const WATCH_R = 6;                // U1-02 §2.1 watch 触发距离
export const DOOR_RANGE = 4;
export const BOUND_R = 9.3;
export const HERO_R = 0.35;
export const CAM = { fov: 18, dist: 56, pitch: 0.58, ty: 1.0, tz: -0.5 };
export const MOVE = { speed: 3.4, jump: 4.6, gravity: 13, yawClamp: 0.75, sens: 0.004 };
export const CORRIDOR_HALF = 1.5;       // U1-02 §5.1 一.5 通道两侧留空

// 站位：镜头朝向为「前」= -z（后墙方向）。空位只保留坐标，不画圈（U1-02 22:40 决定）。
export const SPOTS = {
  neil:   { x: 0.2, z: -6.0 },
  zhang:  { x: -4.2, z: -2.6 },
  zwhy:   { x: -6.4, z: 1.6 },
  kezi:   { x: 5.8, z: 0.6 },
  door:   { x: 6.8, z: -4.4 },
  emptyL: { x: -3.6, z: 5.4 },
  emptyR: { x: 3.8, z: 5.4 },
};
export const STALL = { x: -6.2, z: -4.7 };      // 老张摊位（贴左后墙）
export const STOOL = { x: -4.55, z: -3.5 };     // 开张前小凳：摊位右侧外、不占买东西位置
export const ZHANG_OPEN = { x: -5.6, z: -5.0 }; // 1-1 后：站到柜台后面
export const NEIL_BOSS = {                      // 1-3 后尼尔移向 Boss 入口
  A: { x: 4.45, z: -3.85 },                    // A 版让到侧边
  B: { x: 5.55, z: -4.75 },                    // B 版挡在入口正前方
};

// 深化轮：局部上色的「角落中心」，取 NPC 站位与该角落主要道具之间。
// room.js 用它给地面石板 / 墙段归属颜色，main.js 用它摆局部补光；单点定义防漂移。
export const CORNER_CENTERS = {
  // 键必须跟 TINT_KEYS / room.js 的 extras 一致（都是 `niel`），
  // 而不是 NPC id `neil`（SPOTS / CORNER_OF 用的是后者）。
  niel:  { x: 0.0, z: -6.4 },
  zhang: { x: -5.4, z: -3.9 },
  zwhy:  { x: -7.0, z: 1.4 },
  kezi:  { x: 6.6, z: 0.4 },
};
export const CORNER_KEYS = Object.keys(CORNER_CENTERS);

// §3.4 场景道具坐标。全部贴墙 / 在本人活动圈内，默认灰盒。
export const PROPS = {
  hoop:      { x: -1.95, z: -9.55, y: 3.65 },  // 后墙，尼尔左侧、头顶往上，不压气泡
  ball:      { x: 0.98, z: -5.62, r: 0.23 },   // 尼尔脚边，运球时拿起
  stool:     STOOL,
  startLine: { x: -7.25, z: 3.15 },             // zwhy 身前，平行左墙
  record:    { x: -8.6, z: 0.15 },              // 左墙边，起跑线尽头
  desk:      { x: 7.35, z: -0.5 },              // 稞子哥工位：贴右墙、锚点后面
  bar:       { x: 8.5, z: -1.8 },               // 单杠，仅背景
  cones:     { x: 6.9, z: 2.35, r: 0.9 },      // 四个锥桶围成一圈
};

// §3.2 活动圈：NPC 只在自己的圈里走，不串位、不挡通道。
export const ACTIVITY = {
  neil:   { type: 'box', x: SPOTS.neil.x, z: SPOTS.neil.z, dx: 1.5, dz: 0.5 },
  zhang:  { type: 'point', x: STOOL.x, z: STOOL.z },
  zhangOpen: { type: 'box', x: ZHANG_OPEN.x, z: ZHANG_OPEN.z, dx: 1.2, dz: 0.35 },
  zwhy:   { type: 'circle', x: SPOTS.zwhy.x, z: SPOTS.zwhy.z, r: 1.5 },
  kezi:   { type: 'circle', x: SPOTS.kezi.x, z: SPOTS.kezi.z, r: 2.0 },
};

// 出生点到各 NPC / 灰框的直线通道，§3.4 要求两侧 1.5m 内不放杂物。
export const CORRIDORS = ['neil', 'zhang', 'zwhy', 'kezi', 'door']
  .map((id) => ({ id, a: SPAWN, b: SPOTS[id] }));

export function corridorDistance(x, z) {
  let best = Infinity;
  for (const { a, b } of CORRIDORS) {
    const vx = b.x - a.x, vz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz)));
    best = Math.min(best, Math.hypot(x - (a.x + vx * t), z - (a.z + vz * t)));
  }
  return best;
}

// 四位 NPC：模型文件名与占位色。U1-02 §3.3 动画名以 glb 内实际 clip 为准。
export const NPCS = [
  { id: 'neil',  name: '信仰尼尔', file: '信仰尼尔.glb', color: '#c8c6c2', open: true,  restYaw: 0 },
  { id: 'zhang', name: '老张',     file: '老张.glb',     color: '#ddd8cd', open: false, restYaw: 0 },
  { id: 'zwhy',  name: 'zwhy',    file: 'zwhy.glb',     color: '#c9cdd6', open: false, restYaw: 0 },
  { id: 'kezi',  name: '稞子哥',   file: '稞子哥.glb',   color: '#dcdad2', open: false, restYaw: 0 },
];

export const TINT_KEYS = ['niel', 'zhang', 'zwhy', 'kezi'];
export const TINT_ALIASES = { niel: 'niel', neil: 'niel', zhang: 'zhang', laozhang: 'zhang', zwhy: 'zwhy', kezi: 'kezi', all: 'all' };
export const CORNER_OF = { neil: 'niel', zhang: 'zhang', zwhy: 'zwhy', kezi: 'kezi' };

// ?stage= 对应「通关回房」状态（U1-02 §2.4 / §5.1）。
export const STAGES = {
  '1-1': { open: ['zhang'], tint: ['niel', 'zhang'], cleared: ['1-1'] },
  '1-2': { open: ['zhang', 'zwhy'], tint: ['niel', 'zhang', 'zwhy'], cleared: ['1-1', '1-2'] },
  '1-3': { open: ['zhang', 'zwhy', 'kezi'], tint: ['niel', 'zhang', 'zwhy', 'kezi'], cleared: ['1-1', '1-2', '1-3'] },
  '1-B': { open: ['zhang', 'zwhy', 'kezi'], tint: ['all'], cleared: ['1-1', '1-2', '1-3', '1-B'] },
};
