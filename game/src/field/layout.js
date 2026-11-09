// 死循环运动场。依据用户确认的多视图：南门、登记、椭圆跑道套足球场、
// 西侧顶棚看台、东侧独立篮球场、北侧计分塔及两侧单层房。
// +X 东，+Z 南，-Z 北。序章传送门直接落到南门内广场，没有场外高台或引路。

export const HERO_R = 0.45;
export const HALF_STRAIGHT = 42.2;
export const R_IN = 36.5;
export const TRACK_W = 8;
export const R_OUT = R_IN + TRACK_W;

export const PITCH = { hx: 34, hz: 52.5 }; // 68 × 105
// 东侧球场按参考图放大，几乎占满东边直道的纵向长度。主球场仍保持可走的标准比例，不跟球场一起缩小。
export const COURT = { x: 68, z: 0, hx: 16, hz: 36 }; // 32 × 72
export const TOWER = { x: 0, z: -108, hx: 6, hz: 5, h: 16 };
export const GATE_Z = 116;
// 南门内广场。门洞在 z≈116，登记台在 z≈108。不再使用门外高台或引路。
export const SPAWN = { x: 0, z: 110, yaw: Math.PI };
export const APPROACH_PLATFORM = null;

export const SPOTS = {
  sign: { x: -3.2, z: 112, y: 0 },
  kezi: { x: -8.5, z: 108, y: 0 },
  neil: { x: 60, z: -14, y: 0 },
  neilHold: { x: 68, z: 0, y: 0 },
  sniper: { x: -66, z: 0, y: 7.5 },
  broadcaster: { x: -66.5, z: -8, y: 7.5 },
  aw: { x: 26, z: -82, y: -3.2 },
  note: { x: 29, z: -83.2, y: -3.2 },
  starter: { x: 22, z: 76, y: 0 },
  maint: { x: -54, z: 16, y: 0 },
  chain: { x: -65, z: -78, y: 7.5 },
  writing: { x: -40, z: -95, y: 4 },
  control: { x: 26, z: -107.2, y: 0 },
  termScore: { x: 22, z: -109, y: 0 },
  termAdmin: { x: 29, z: -110, y: 0 },
  pipe: { x: 30.5, z: -111, y: 0 },
  speakerEast: { x: 86.2, z: 4, y: 0 },
  speakerWest: { x: -66, z: 12, y: 7.5 },
  speakerTop: { x: -68, z: -28, y: 7.5 },
  speakerTower: { x: 4.2, z: -100.5, y: 0 },
  whistle: { x: 68, z: 12, y: 0 },
  awPanel: { x: 6, z: -99, y: 0 },
  loop: { x: 0, z: -100.2, y: 0 },
  purge: { x: -3.2, z: -99.2, y: 0 },
  truth: { x: 3.2, z: -99.2, y: 0 },
  exit: { x: 0, z: -120, y: 0 },
  football: { x: 0, z: 0, y: 0 },
  towerScreen: { x: 0, z: -102.6, y: 11 },
};

const box = (id, x0, y0, z0, x1, y1, z1) => ({ id, min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)] });

export const SOLIDS = [
  box('fence-s-w', -92, 0, 115.2, -5.2, 1.15, 117.4),
  box('fence-s-e', 5.2, 0, 115.2, 92, 1.15, 117.4),
  box('fence-n-w', -92, 0, -128, -5.2, 1.15, -125.6),
  box('fence-n-e', 5.2, 0, -128, 92, 1.15, -125.6),
  box('fence-w', -92, 0, -128, -89.6, 1.15, 117.4),
  box('fence-e', 89.6, 0, -128, 92, 1.15, 117.4),
  box('gate-w', -8.2, 0, 114.2, -5.2, 6.2, 118.2),
  box('gate-e', 5.2, 0, 114.2, 8.2, 6.2, 118.2),
  box('desk', -12.2, 0, 106.2, -7.2, 1.15, 110.2),
  box('seat-n', -62, 0.2, -36, -53, 6.8, 13.2),
  box('seat-s', -62, 0.2, 18.8, -53, 6.8, 36),
  box('maint-door', -58.2, 0, 14.2, -53.6, 2.5, 17.8),
  box('stand-back', -76, 0, -36, -72, 8, 36),
  box('roof', -78, 10.4, -50, -50, 11.3, 50),
  box('tower', -6.2, 0, -113.2, 6.2, 16, -102.8),
  box('record-n', -34, 0, -114.5, -16, 4.8, -113.2),
  box('record-w', -34, 0, -113.2, -32.7, 4.8, -102),
  box('record-e', -17.3, 0, -113.2, -16, 4.8, -102),
  box('record-s-w', -34, 0, -103.4, -27.2, 4.8, -102),
  box('record-s-e', -22.8, 0, -103.4, -16, 4.8, -102),
  box('ctrl-w', 16, 0, -114.5, 17.2, 4.8, -102),
  box('ctrl-e', 32.8, 0, -114.5, 34, 4.8, -102),
  box('ctrl-n', 16, 0, -114.5, 34, 4.8, -113.2),
  box('ctrl-s-w', 16, 0, -104.2, 23.2, 4.8, -102.8),
  box('ctrl-s-e', 28.8, 0, -104.2, 34, 4.8, -102.8),
  box('sim-w', 16, -3.2, -86, 17.2, 1.2, -76),
  box('sim-e', 32.6, -3.2, -86, 34, 1.2, -76),
  box('sim-n', 16, -3.2, -86, 34, 1.2, -84.6),
  box('duct-w', -70.2, 4, -90, -68.2, 9.2, -40),
  box('duct-e', -62, 4, -90, -60, 9.2, -40),
  box('ramp-n-w', -74, 4, -98.2, -69.2, 9.2, -96.6),
  box('ramp-n-e', -60.6, 4, -98.2, 24, 9.2, -96.6),
  box('ramp-s-w', -74, 4, -93.4, -69.2, 9.2, -91.6),
  box('ramp-s-e', -60.6, 4, -93.4, 24, 9.2, -91.6),
  box('goal-n', -4.2, 0, -53.4, 4.2, 2.5, -52.5),
  box('goal-s', -4.2, 0, 52.5, 4.2, 2.5, 53.4),
  box('hoop-n', 67.1, 0, -37.4, 68.9, 3.6, -36.2),
  box('hoop-s', 67.1, 0, 36.2, 68.9, 3.6, 37.4),
  box('light-nw', -56.2, 0, -90.2, -51.8, 16, -85.8),
  box('light-ne', 51.8, 0, -90.2, 56.2, 16, -85.8),
  box('light-sw', -56.2, 0, 85.8, -51.8, 16, 90.2),
  box('light-se', 51.8, 0, 85.8, 56.2, 16, 90.2),
  box('east-seat', 88.2, 0, -18, 94.5, 2.4, 18),
];

// 八只广播，四组各两只。交互点仍用 SPOTS 里每组的代表位置。
// 初期看台不放人。这几位只在入口、场边和附属区，远离尼尔，也不站上通风道。
// 套件没有单独的保洁模型，保洁沿用场地管理员外形。
export const BACKGROUND_CREW = [
  { id: 'grounds', file: 'groundskeeper', role: '场务', x: 14, z: 109, x2: 20, z2: 109, yaw: Math.PI },
  { id: 'cleaner', file: 'groundskeeper', role: '保洁', x: -30, z: 46, yaw: 0.4 },
  { id: 'kit', file: 'manager', role: '器材', x: 8, z: 84, x2: 8, z2: 90, yaw: Math.PI },
  { id: 'athlete', file: 'player', role: '运动者', x: -22, z: -18, x2: -22, z2: -30, yaw: Math.PI },
];

export const SPEAKER_GROUPS = {
  east: [{ x: 86.2, z: -10, y: 0 }, { x: 86.2, z: 12, y: 0 }],
  west: [{ x: -66.2, z: 12, y: 7.5 }, { x: -66.5, z: -8, y: 7.5 }],
  top: [{ x: -68.4, z: -28, y: 7.5 }, { x: -68.4, z: 24, y: 7.5 }],
  tower: [{ x: -4.4, z: -100.6, y: 0 }, { x: 4.4, z: -100.6, y: 0 }],
};

export const EAST_BLOCK = box('crowd-east', 74, 0, -2, 84, 2.2, 8);
export const EXIT_BLOCK = box('exit-gate', -5.2, 0, -128, 5.2, 3.2, -125.6);

export function floorY(x, z) {
  if (x < -48 && x > -74 && z > 40 && z < 52) return 7.5 * Math.min(1, Math.max(0, (-48 - x) / 22));
  if (x < -48 && x > -74 && z < -40 && z > -52) return 7.5 * Math.min(1, Math.max(0, (-48 - x) / 22));
  if (x <= -62 && x >= -74 && z >= -40 && z <= 40) return 7.5;
  if (x <= -60 && x >= -70 && z < -40 && z >= -96) return 7.5;
  if (z <= -92 && z >= -98 && x >= -70 && x <= 24) return 7.5 * (1 - Math.min(1, Math.max(0, (x + 70) / 94)));
  if (x > 18 && x < 34 && z > -86 && z < -74) {
    if (z > -80) return -3.2 * Math.min(1, Math.max(0, (-74 - z) / 6));
    return -3.2;
  }
  return 0;
}

function hits(solid, foot) {
  return !(solid.max[1] < foot + 0.25 || solid.min[1] > foot + 1.6);
}
function push(x, z, solid) {
  const minx = solid.min[0] - HERO_R, maxx = solid.max[0] + HERO_R;
  const minz = solid.min[2] - HERO_R, maxz = solid.max[2] + HERO_R;
  if (x < minx || x > maxx || z < minz || z > maxz) return null;
  const dl = x - minx, dr = maxx - x, db = z - minz, df = maxz - z, m = Math.min(dl, dr, db, df);
  if (m === dl) return { x: minx, z };
  if (m === dr) return { x: maxx, z };
  if (m === db) return { x, z: minz };
  return { x, z: maxz };
}

export function collide(x, z, dx, dz, opts = {}) {
  let nx = Math.min(100, Math.max(-100, x + dx));
  let nz = Math.min(140, Math.max(-140, z + dz));
  const list = SOLIDS.concat(opts.blockEast ? [EAST_BLOCK] : [], opts.exitOpen ? [] : [EXIT_BLOCK]);
  for (let n = 0; n < 4; n++) {
    const foot = floorY(nx, nz);
    for (const s of list) {
      if (!hits(s, foot)) continue;
      const p = push(nx, nz, s);
      if (p) { nx = p.x; nz = p.z; }
    }
  }
  return { x: nx, z: nz, y: floorY(nx, nz) };
}

export function travel(points, opts = {}) {
  let x = points[0].x, z = points[0].z, y = floorY(x, z);
  for (let i = 1; i < points.length; i++) {
    const g = points[i];
    let stuck = 0;
    for (let n = 0; n < 800; n++) {
      const dx = g.x - x, dz = g.z - z, d = Math.hypot(dx, dz);
      if (d < 0.6) break;
      const step = Math.min(0.35, d);
      const px = x, pz = z;
      const r = collide(x, z, (dx / d) * step, (dz / d) * step, opts);
      x = r.x; z = r.z; y = r.y;
      if (Math.hypot(x - px, z - pz) < 0.015) {
        if (++stuck > 4) return { ok: false, stuck: { x, z, y }, goal: g, index: i };
      } else stuck = 0;
    }
    if (Math.hypot(g.x - x, g.z - z) > 1.4) return { ok: false, missed: g, at: { x, z, y }, index: i };
  }
  return { ok: true, end: { x, z, y } };
}

export function insideInner(x, z) {
  const az = Math.abs(z);
  if (az <= HALF_STRAIGHT) return Math.abs(x) <= R_IN;
  const cz = Math.sign(z) * HALF_STRAIGHT;
  return Math.hypot(x, z - cz) <= R_IN;
}
export function outsideOuter(x, z) {
  const az = Math.abs(z);
  if (az <= HALF_STRAIGHT) return Math.abs(x) >= R_OUT;
  const cz = Math.sign(z) * HALF_STRAIGHT;
  return Math.hypot(x, z - cz) >= R_OUT;
}

export const ROUTES = {
  gateToDesk: [SPAWN, { x: -6, z: 108 }],
  gateToPitch: [SPAWN, { x: 0, z: 90 }, { x: 8, z: 50 }, { x: 8, z: 12 }, { x: 0, z: 2 }],
  gateToNeil: [SPAWN, { x: 0, z: 90 }, { x: 28, z: 70 }, { x: 52, z: 16 }, { x: 60, z: -12 }],
  gateToRecords: [SPAWN, { x: 12, z: 20 }, { x: 40, z: -40 }, { x: 40, z: -100 }, { x: -25, z: -100.4 }, { x: -25, z: -108 }],
  pitchToSniper: [{ x: 0, z: 0 }, { x: -40, z: 30 }, { x: -46, z: 44 }, { x: -68, z: 44 }, { x: -66, z: 2 }],
  sniperToChain: [{ x: -66, z: 0 }, { x: -65, z: -50 }, { x: -65, z: -78 }],
  chainToControl: [{ x: -65, z: -78 }, { x: -65, z: -95 }, { x: 8, z: -95 }, { x: 24, z: -95 }, { x: 26, z: -100 }, { x: 26, z: -107 }],
  pitchToAw: [{ x: 0, z: 0 }, { x: 30, z: -40 }, { x: 26, z: -70 }, { x: 26, z: -82 }],
  pitchToStarter: [{ x: 0, z: 20 }, { x: 22, z: 76 }],
  pitchToMaint: [{ x: 0, z: 10 }, { x: -40, z: 16 }, { x: -53, z: 16 }],
  courtToTower: [{ x: 64, z: 0 }, { x: 40, z: -40 }, { x: 12, z: -70 }, { x: 12, z: -96 }, { x: 0, z: -99 }],
  towerToExit: [{ x: 0, z: -99 }, { x: 12, z: -100 }, { x: 12, z: -122 }, { x: 0, z: -122 }, { x: 0, z: -132 }],
  pitchToEast: [{ x: 0, z: 4 }, { x: 50, z: 4 }, { x: 70, z: 4 }],
  eastBlocked: [{ x: 68, z: 12 }, { x: 78, z: 2 }],
};
