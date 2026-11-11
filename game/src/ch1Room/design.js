// Approved lighting/proportion reference, 2026-11-12. Units are game-world units.
export const ROOM_SCALE = 0.78;
export const ROOM_RADIUS = Number((10 * ROOM_SCALE).toFixed(2));
export const RESIDENT_HEIGHT = 3.0;
export const PLAYER_SCALE = 1.35;
export const PLAYER_RADIUS = 0.42;

// Move furniture as complete objects; do not squash it with the floor footprint.
const frames = {
  Stall: { from: [-6, -5.5], to: [-4.15, -3.8], scale: [1.1, 1.1, 1.1] },
  Stool: { from: [-4.15, -5.6], to: [-1.9, -4.0], scale: [1.7, 1.7, 1.7] },
  Basketball: { from: [-1.15, -9.12], to: [-0.65, -7.05], scale: [1.25, 1.12, 1.25] },
  ExitStructure: { from: [5, -7.2], to: [3.8, -5.7], scale: [1.1, 1.2, 0.78] },
  BossEntrance: { from: [0, -9.1], to: [0, -7.1], scale: [1.2, 1.2, 1.0] },
  RecordBoard: { from: [-8.05, -1], to: [-6.15, -0.8], scale: [1.15, 1.15, 1.15] },
  Workstation: { from: [7.9, -2], to: [5.9, -2], scale: [1.2, 1.2, 1.2] },
  PullUpBar: { from: [8.25, 2.7], to: [6.3, 1.8], scale: [1.2, 1.2, 1.2] },
  Cones: { from: [6.65, 0], to: [5.0, 0.35], scale: [1.5, 1.2, 1.5] },
  WallLight: { from: [0, 0], to: [0.65, -0.25], scale: [1, 1, 1] },
};
const aliases = {
  StallCover: "Stall", StallStock: "Stall", StallLighting: "Stall",
  RecordFace: "RecordBoard", DeskLighting: "Workstation",
};
export function frameFor(role) {
  return frames[aliases[role] || role] || {
    from: [0, 0], to: [0, 0], scale: [ROOM_SCALE, role === "Floor" ? 1 : 1.05, ROOM_SCALE],
  };
}
export function modelPoint(role, x, y, z) {
  const f = frameFor(role);
  return [
    f.to[0] + (x - f.from[0]) * f.scale[0],
    y * f.scale[1],
    f.to[1] + (z - f.from[1]) * f.scale[2],
  ];
}
export const BASKET = modelPoint("Basketball", -1.15, 2.65, -8.65);

export const PRACTICALS = [
  {
    id: "stall-strip", fixture: "StallLighting", type: "area", color: "#ffd3a0", kelvin: 2700,
    position: modelPoint("Stall", -6, 3.28, -5.02),
    target: modelPoint("Stall", -5.7, 1.0, -5.45),
    intensity: 24, width: 3.08, height: 0.3,
  },
  {
    id: "wall-sconce", fixture: "WallLight", type: "point", color: "#ffc589", kelvin: 3000,
    position: modelPoint("WallLight", -2.7, 3.35, -6.35), intensity: 3.2, distance: 3.8,
  },
  {
    id: "desk-reading", fixture: "DeskLighting", type: "spot", color: "#ffe0b5", kelvin: 3200,
    position: modelPoint("Workstation", 8.18, 1.66, -2.16),
    target: modelPoint("Workstation", 7.95, 1.23, -2.07),
    intensity: 0.65, distance: 3.2, angle: 0.95, penumbra: 1,
  },
];
