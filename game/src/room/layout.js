// 摆放数据，来自 art/reference/序章初始房间/layout.json（单位米，x 向右，z 朝镜头，原点 = 平台中心）
// 门前对白和键盘推门用同一距离。门框会把人挡在离门心大约 3 米，比旧的 2.6 米更远。
export const DOOR_RANGE = 4;

export const L = {
  R: 10,
  monitorWall: { x: -6.5, z: -4.5 },
  boxesPrinter: { x: -8, z: 0 },
  lampA: { x: -8.5, z: 5 },
  lampB: { x: -3, z: -4 },
  shelf: { x: -2.5, z: -8 },
  terminal: { x: 0.5, z: -8.5, rotY_extra_rad: -0.32 }, // S4：朝向中心后再转 -0.32rad（美术已定稿）
  pod: { x: 0.5, z: -6, y: 10 },
  notes: { x: 1.8, z: -8.2 },
  blob: { x: -0.8, z: -2, y: 1.6 },
  holo: { x: -0.5, z: 1.5, r: 2.0 },
  hero: { x: -0.5, z: 1.5 },
  arrowSign: { x: 4.5, z: -4 },
  portal: { x: 7.5, z: -4.5 },
  codeCube: { x: 8, z: 1 },
  brokenCard: { x: 6.5, z: 5 },
  cone: { x: 4.5, z: 7 },
  warnSign: { x: -6, z: 9.2 },
};
