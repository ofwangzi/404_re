import assert from 'node:assert/strict';
import { collide } from '../src/field/layout.js';
import { MOVE_SPEED, substeps, travelDistance } from '../src/motion.js';

const dt = 1 / 7;
const slow = travelDistance(dt);
assert.ok(Math.abs(slow - MOVE_SPEED * dt) < 0.02, `低帧率应走完真实时间，实际 ${slow}`);
const parts = substeps(dt);
assert.ok(parts.h <= 0.05 + 1e-9 && parts.n * parts.h === parts.budget);

let x = 0, z = 56;
const sub = substeps(0.2);
for (let i = 0; i < sub.n; i++) {
  const r = collide(x, z, 0, -MOVE_SPEED * sub.h, {});
  x = r.x; z = r.z;
}
assert.ok(z > 53.5, `球门应挡住，实际 z=${z}`);
assert.ok(z < 55, `应有向前位移，实际 z=${z}`);
console.log('ok 真实时间移动', slow.toFixed(3), 'm /', dt.toFixed(3), 's；球门停在 z', z.toFixed(2));
