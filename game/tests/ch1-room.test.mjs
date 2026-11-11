import assert from "node:assert/strict";
import {
  normalizeState,
  previewState,
  completeStage,
} from "../src/ch1Room/state.js";
import { chooseBehavior, desiredState } from "../src/ch1Room/behaviors.js";
import { collide, CONTROL } from "../src/ch1Room/layout.js";
import { linesFor } from "../src/ch1Room/dialogue.js";
import { createSaveStore } from "../src/sys/save.js";

let s = normalizeState();
assert.deepEqual(s.unlockedStages, ["1-1"]);
assert.equal(s.npcOpen.zhang, false);
assert.equal(s.doorState, "empty");
assert.equal(
  completeStage(s, "1-B"),
  s,
  "locked stages must not grant progress",
);
for (const [stage, npc, next] of [
  ["1-1", "zhang", "1-2"],
  ["1-2", "zwhy", "1-3"],
  ["1-3", "kezi", "1-B"],
]) {
  s = completeStage(s, stage);
  assert.equal(s.npcOpen[npc], true);
  assert.ok(s.unlockedStages.includes(next));
}
assert.equal(s.tint.niel, 3);
assert.equal(
  s.tint.zwhy,
  false,
  "opening a side stage must not color its corner",
);
s = completeStage(s, "1-S1", 75);
assert.equal(s.record, 75);
assert.equal(s.returnNpcId, "zwhy");
assert.equal(s.tint.zwhy, true);
s = completeStage(s, "1-S1", 85);
assert.equal(s.record, 75);
s = completeStage(s, "1-B");
assert.equal(s.doorState, "ch2");
assert.equal(s.tint.roomFull, true);
const store = createSaveStore();
store.create({ checkpoint: "C1-ROOM" });
store.update({ flags: { ch1Room: s } });
assert.deepEqual(normalizeState(store.load().flags.ch1Room), s);
assert.equal(store.load().checkpoint, "C1-ROOM");
const raw = normalizeState(),
  p = previewState(raw, new URLSearchParams("open=zhang&tint=all&niel=A"));
assert.equal(p.neilVariant, "A");
assert.equal(p.npcOpen.zhang, true);
assert.equal(
  p.npcOpen.kezi,
  true,
  "full-room preview represents the Boss clear",
);
assert.equal(raw.npcOpen.zhang, false);
assert.equal(raw.tint.roomFull, false);
assert.deepEqual(
  previewState({}, new URLSearchParams("stage=1-3")).clearedStages,
  ["1-1", "1-2", "1-3"],
);
assert.equal(
  previewState({}, new URLSearchParams("stage=garbage")).doorState,
  "empty",
);
assert.notDeepEqual(
  linesFor("niel", previewState({}, new URLSearchParams("niel=A"))).lines,
  linesFor("niel", raw).lines,
);
assert.equal(
  linesFor("kezi", raw).lines[0],
  "现在不是办理时间。前面三段走完，再来窗口。",
);
assert.equal(
  desiredState({
    talk: true,
    distance: 1,
    acting: true,
    time: 0,
    watchUntil: 3,
  }),
  "talk",
);
assert.equal(
  desiredState({
    talk: false,
    distance: 3,
    acting: true,
    time: 0,
    watchUntil: 3,
  }),
  "engage",
);
assert.equal(
  desiredState({
    talk: false,
    distance: 7,
    acting: true,
    time: 1,
    watchUntil: 3,
  }),
  "watch",
);
assert.equal(
  desiredState({
    talk: false,
    distance: 7,
    acting: true,
    time: 4,
    watchUntil: 3,
  }),
  "act",
);
for (const id of ["niel", "zhang", "zwhy", "kezi"])
  for (const open of [false, true]) {
    if (id === "niel" && !open) continue;
    const history = [];
    for (let i = 0; i < 3; i++)
      history.push(chooseBehavior(id, open, history, () => 0.3).id);
    assert.equal(new Set(history).size, 3, `${id} needs varied idle actions`);
  }
const p2 = collide(20, 20, []);
assert.ok(Math.hypot(p2.x, p2.z) < 10);
const blocked = collide(0.6, 0, [{ x: 0, z: 0, w: 1, d: 1 }]);
assert.ok(blocked.x >= 0.92 - 1e-9);
assert.deepEqual(CONTROL, {
  speed: 3.4,
  jump: 4.6,
  gravity: 13,
  yaw: 0.75,
  interact: 3.4,
  watch: 6,
});
console.log(
  "ok U1 room progression, save roundtrip, preview isolation, dialogue, priority, repertoire and collision",
);
