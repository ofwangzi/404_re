// User reference 2026-11-15: square flagstones, NEIL SHOP counter, bench,
// right-wall record board, entrance steps. Units are game-world units.
export const ROOM_SCALE = 0.78;
export const ROOM_RADIUS = Number((10 * ROOM_SCALE).toFixed(2));
export const RESIDENT_HEIGHT = 3.0;
export const PLAYER_SCALE = 1.1475;
export const PLAYER_RADIUS = 0.42;

// Furniture is authored in local coordinates (front = +Z) and placed with a
// yaw so counters and boards face into the room like the reference.
const frames = {
  // Stall stands off the wall so a walkable lane remains behind the counter.
  Stall: { to: [-4.45, -3.9], yaw: 0.42 },
  StallCover: { to: [-4.45, -3.9], yaw: 0.42 },
  StallStock: { to: [-4.45, -3.9], yaw: 0.42 },
  StallLighting: { to: [-4.45, -3.9], yaw: 0.42 },
  StallSign: { to: [-4.45, -3.9], yaw: 0.42 },
  Bench: { to: [-2.7, -2.3], yaw: 0.5 },
  ExitStructure: { to: [4.3, -6.1], yaw: -0.6 },
  BossEntrance: { to: [0.4, -7.3], yaw: 0 },
  // Boards stand in front of the coping inner face (7.16) so wall caps never
  // cut across their faces where the wall drops from three courses to two.
  RecordBoard: { to: [6.18, -3.16], yaw: -1.25 },
  RecordFace: { to: [6.18, -3.16], yaw: -1.25 },
  StageBoard: { to: [-6.72, -2.14], yaw: 1.25 },
  StageSign: { to: [-5.5, -0.4], yaw: 0.5 },
  Workstation: { to: [6.15, -0.7], yaw: -1.35 },
  DeskLighting: { to: [6.15, -0.7], yaw: -1.35 },
  PullUpBar: { to: [6.3, 2.2], yaw: -0.34 },
  WallLight: { to: [-3.26, -6.43], yaw: 0 },
  WallLightLeft: { to: [-6.32, -3.47], yaw: Math.PI / 2 },
};
export function frameFor(role) {
  const f = frames[role];
  return f
    ? { from: [0, 0], to: f.to, yaw: f.yaw || 0, scale: [1, 1, 1] }
    : { from: [0, 0], to: [0, 0], yaw: 0, scale: [1, 1, 1] };
}
export function modelPoint(role, x, y, z) {
  const f = frameFor(role);
  const c = Math.cos(f.yaw),
    s = Math.sin(f.yaw),
    lx = (x - f.from[0]) * f.scale[0],
    lz = (z - f.from[1]) * f.scale[2];
  return [f.to[0] + lx * c + lz * s, y * f.scale[1], f.to[1] - lx * s + lz * c];
}
export const BASKET = [-1.7, 2.6, -6.9];

export const PRACTICALS = [
  {
    id: "stall-strip",
    fixture: "StallLighting",
    type: "area",
    color: "#ffd3a0",
    kelvin: 2700,
    position: modelPoint("StallLighting", 0, 3.0, 0.62),
    target: modelPoint("StallLighting", 0, 1.0, 0.1),
    intensity: 24,
    width: 3.0,
    height: 0.3,
  },
  {
    id: "wall-sconce",
    fixture: "WallLight",
    type: "point",
    color: "#ffc589",
    kelvin: 3000,
    position: modelPoint("WallLight", 0, 2.07, 0.43),
    intensity: 3.2,
    distance: 3.8,
  },
  {
    id: "left-sconce",
    fixture: "WallLightLeft",
    type: "point",
    color: "#ffc589",
    kelvin: 3000,
    position: modelPoint("WallLightLeft", 0, 2.07, 0.43),
    intensity: 3.2,
    distance: 3.8,
  },
  {
    id: "desk-reading",
    fixture: "DeskLighting",
    type: "spot",
    color: "#ffe0b5",
    kelvin: 3200,
    position: modelPoint("DeskLighting", 0.28, 1.66, -0.16),
    target: modelPoint("Workstation", 0.05, 1.23, -0.07),
    intensity: 0.65,
    distance: 3.2,
    angle: 0.95,
    penumbra: 1,
  },
];
