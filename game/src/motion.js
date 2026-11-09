// 真实时间推进，碰撞按小步拆开。低帧率不再把整帧裁成 0.05 秒。
// 只有超过 HITCH 的卡顿才截掉多余时间，避免切出页面后一帧穿场。

export const MOVE_SPEED = 8.5;
export const COLLISION_STEP = 0.05;
export const HITCH = 0.25;

export function substeps(dt) {
  const budget = Math.min(Math.max(0, dt), HITCH);
  if (budget <= 0) return { budget: 0, n: 0, h: 0 };
  const n = Math.max(1, Math.ceil(budget / COLLISION_STEP));
  return { budget, n, h: budget / n };
}

export function travelDistance(dt, speed = MOVE_SPEED) {
  return substeps(dt).budget * speed;
}
