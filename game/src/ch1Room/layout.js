import { ROOM_RADIUS, PLAYER_RADIUS, modelPoint } from "./design.js";
export const RADIUS = ROOM_RADIUS;
export const CONTROL = {
  speed: 3.4,
  jump: 4.6,
  gravity: 13,
  yaw: 0.75,
  interact: 3.4,
  watch: 6,
};
export const SPAWN = { x: 0, z: 5.8 };
export const DOOR = (() => {
  const [x, , z] = modelPoint("ExitStructure", 0, 0, -0.5);
  return { x, z };
})();
export const RESERVED = [
  { x: -3.9, z: 3.9 },
  { x: 3.9, z: 3.9 },
];
export const NPCS = [
  {
    id: "niel",
    name: "信仰尼尔",
    file: "信仰尼尔",
    x: -1.2,
    z: -3.6,
    yaw: 0,
    radius: 1.2,
  },
  {
    id: "zhang",
    name: "老张",
    file: "老张",
    x: -2.595,
    z: -2.107,
    yaw: 0.5,
    radius: 1.0,
  },
  {
    id: "zwhy",
    name: "zwhy",
    file: "zwhy",
    x: -4.6,
    z: 0.6,
    yaw: 0,
    radius: 1.2,
  },
  {
    id: "kezi",
    name: "稞子哥",
    file: "稞子哥",
    x: 4.66,
    z: -0.47,
    yaw: -1.0,
    radius: 1.4,
  },
];
export function anchorFor(id, state) {
  const p = NPCS.find((n) => n.id === id);
  if (id === "zhang" && state.npcOpen.zhang) {
    const [x, , z] = modelPoint("Stall", 0, 0, -1.05);
    return { x, z, yaw: 0.42 };
  }
  if (id === "niel" && state.clearedStages.includes("1-3"))
    return { x: state.neilVariant === "A" ? 1.0 : 0, z: -5.2, yaw: Math.PI };
  return { x: p.x, z: p.z, yaw: p.yaw };
}
export function collide(x, z, obstacles, radius = PLAYER_RADIUS) {
  const d = Math.hypot(x, z),
    limit = RADIUS - 0.65 - radius;
  if (d > limit) {
    x *= limit / d;
    z *= limit / d;
  }
  for (const b of obstacles) {
    if (b.disabled) continue;
    // Resolve in the obstacle's local frame so rotated counters keep a tight
    // footprint; a world AABB would swallow the lane behind the stall.
    const c = Math.cos(b.yaw || 0),
      s = Math.sin(b.yaw || 0),
      dx = x - b.x,
      dz = z - b.z;
    let lx = dx * c - dz * s,
      lz = dx * s + dz * c;
    const px = b.w / 2 + radius - Math.abs(lx),
      pz = b.d / 2 + radius - Math.abs(lz);
    if (px > 0 && pz > 0) {
      if (px < pz) lx += (lx < 0 ? -1 : 1) * px;
      else lz += (lz < 0 ? -1 : 1) * pz;
      x = b.x + lx * c + lz * s;
      z = b.z - lx * s + lz * c;
    }
  }
  const bounded = Math.hypot(x, z);
  if (bounded > limit) {
    x *= limit / bounded;
    z *= limit / bounded;
  }
  return { x, z };
}
