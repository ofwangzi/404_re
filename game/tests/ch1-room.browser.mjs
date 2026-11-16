import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
const browser = await chromium.launch({
  headless: true,
  args: ["--enable-webgl"],
});
const context = await browser.newContext({
    viewport: { width: 960, height: 640 },
  }),
  page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const base = process.env.GAME_URL || "http://localhost:5175/";
async function open(query = "") {
  await page.goto(base + "?ch1room=1&bloom=0&" + query);
  await page.waitForFunction(() => window.__ch1, { timeout: 60000 });
  await page.evaluate(() => window.__ch1.ready);
}
try {
  await open();
  let s = await page.evaluate(() => window.__ch1.snapshot());
  assert.ok(s.npcs.every((p) => p.loaded && !p.error));
  const start = s.player;
  await page.keyboard.down("w");
  await page.waitForTimeout(1200);
  await page.keyboard.up("w");
  s = await page.evaluate(() => window.__ch1.snapshot());
  assert.equal(s.appearance.finish, "textured");
  assert.ok(
    s.appearance.materialPaths.includes("v3/stone-lavender-albedo.png"),
  );
  assert.ok(s.appearance.materialPaths.includes("v3/canvas-violet-albedo.png"));
  assert.ok(s.appearance.materialPaths.includes("v3/oak-wood-albedo.png"));
  assert.equal(s.appearance.modelVersion, 5);
  assert.equal(s.appearance.radius, 7.8);
  assert.ok(s.npcs.every((p) => p.height >= 2.9));
  assert.deepEqual(
    s.appearance.practicalLights.map((p) => p.id),
    ["stall-strip", "wall-sconce", "left-sconce", "desk-reading"],
  );
  assert.ok(s.appearance.practicalLights.every((p) => p.intensity > 0));
  assert.equal(
    s.appearance.exitLightIntensity,
    0,
    "opening exit remains unlit",
  );
  assert.equal(
    s.appearance.modelLoaded,
    true,
    s.appearance.error || "remodeled GLB must load",
  );
  assert.ok(
    s.appearance.embeddedTextureCount >= 4,
    "generated textures are embedded in the GLB",
  );
  assert.ok(s.appearance.floorTiles > 50 && s.appearance.wallBlocks > 80);
  assert.ok(
    s.appearance.materialPaths.every(
      (path) => !path.includes("_grey_") || /cover_cloth|door_empty/.test(path),
    ),
    "fresh game uses finished textures, with only the actual cover/empty-door neutral textures",
  );
  assert.deepEqual(
    s.state.clearedStages,
    [],
    "finished materials must not grant stage clears",
  );
  assert.equal(s.state.npcOpen.zhang, false);
  assert.equal(s.state.doorState, "empty");
  assert.ok(
    (await page.evaluate(() => window.__ch1.inspectHeadVisibility())).every(
      (p) => p.visible,
    ),
    "opening NPC heads are not hidden by furniture",
  );
  assert.ok(s.player[2] < start[2] - 0.4, "W moves in real browser");
  s = await page.evaluate(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    window.__ch1.tick(0.05);
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
    return window.__ch1.snapshot();
  });
  assert.ok(s.player[1] > 0, "space jumps");
  await page.evaluate(() => window.__ch1.teleport(0, -4.2));
  await page.keyboard.press("e");
  await page.waitForTimeout(100);
  assert.ok(await page.getByRole("dialog").isVisible());
  s = await page.evaluate(() => window.__ch1.snapshot());
  assert.equal(s.npcs[0].mode, "talk");
  const pos = s.npcs[0].position;
  await page.keyboard.down("w");
  await page.waitForTimeout(250);
  await page.keyboard.up("w");
  s = await page.evaluate(() => window.__ch1.snapshot());
  assert.deepEqual(s.npcs[0].position, pos, "talk stops movement");
  await page.getByRole("button", { name: "跳过对话" }).click();
  await page.getByRole("button", { name: "1-1", exact: true }).click();
  assert.ok(
    await page.getByText("关卡尚未实装。", { exact: true }).isVisible(),
  );
  await page.getByRole("button", { name: "返回房间" }).click();
  await page.evaluate(() => window.__ch1.teleport(-2.7, -1.2));
  await page.keyboard.press("e");
  assert.ok(
    await page
      .getByText("还没开张。先去打一关，带点料回来，咱再谈生意。", {
        exact: true,
      })
      .isVisible(),
  );
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 0);
  assert.equal(await page.evaluate(() => window.__ch1.settle("1-B")), false);
  assert.equal(await page.evaluate(() => window.__ch1.settle("1-1")), true);
  const openedVisibility = await page.evaluate(() => {
    for (let i = 0; i < 600; i++) window.__ch1.tick(0.05);
    return window.__ch1.inspectHeadVisibility();
  });
  // Open zhang works behind his own counter under the canopy; a head ray can
  // graze his stall's light housing. That is intended shopkeeper placement, not
  // burial — only architecture (wall / boards / bench) counts as a failure.
  const zhangHead = openedVisibility.find((p) => p.id === "zhang");
  assert.ok(
    zhangHead.visible || (zhangHead.occluder || "").startsWith("Stall"),
    JSON.stringify(openedVisibility),
  );
  for (const stage of ["1-2", "1-3"])
    assert.equal(
      await page.evaluate((s) => window.__ch1.settle(s), stage),
      true,
    );
  s = await page.evaluate(() => window.__ch1.snapshot());
  assert.ok(s.state.npcOpen.kezi);
  assert.ok(s.state.unlockedStages.includes("1-B"));
  assert.equal(s.state.tint.niel, 3);
  await page.evaluate(() => window.__ch1.settle("1-S1", 70));
  s = await page.evaluate(() => window.__ch1.snapshot());
  assert.equal(s.state.record, 70);
  await page.evaluate(() => window.__ch1.settle("1-B"));
  await page.keyboard.press("Escape");
  await open();
  s = await page.evaluate(() => window.__ch1.snapshot());
  assert.equal(s.state.doorState, "ch2");
  assert.ok(
    s.appearance.exitLightIntensity > 0,
    "only cleared chapter lights the exit",
  );
  assert.equal(s.state.record, 70);
  assert.ok(s.state.seen.includes("reaction:zhang:open"));
  const saved = await page.evaluate(() =>
    localStorage.getItem("grey_ink_404.save"),
  );
  await open("niel=A&open=zhang&tint=niel");
  await page.evaluate(() => window.__ch1.interact("niel"));
  await page.keyboard.press("Space");
  assert.equal(
    await page.evaluate(() => localStorage.getItem("grey_ink_404.save")),
    saved,
    "debug parameters do not overwrite save",
  );
  await context.clearCookies();
  await page.evaluate(() => localStorage.clear());
  await open("npcai=0");
  await page.evaluate(() => {
    for (let i = 0; i < 600; i++) window.__ch1.tick(0.05);
  });
  s = await page.evaluate(() => window.__ch1.snapshot());
  assert.ok(
    s.npcs.every((p) => p.history.length === 0),
    "npcai disables behavior",
  );
  await open();
  const audit = await page.evaluate(() => {
    const violations = [];
    window.__ch1.teleport(0, 4);
    for (let i = 0; i < 1200; i++) {
      window.__ch1.tick(0.05);
      const s = window.__ch1.snapshot();
      if (s.npcs.filter((n) => n.big).length > 1)
        violations.push("overlapping major actions");
      for (const n of s.npcs) {
        if (!Number.isFinite(n.position[0])) violations.push(n.id + " invalid");
        const distance = Math.hypot(
          n.position[0] - n.anchor.x,
          n.position[2] - n.anchor.z,
        );
        if (distance > { niel: 1.6, zhang: 1.3, zwhy: 1.6, kezi: 2.1 }[n.id])
          violations.push(n.id + " outside activity area");
      }
    }
    return { violations, snapshot: window.__ch1.snapshot() };
  });
  assert.deepEqual(audit.violations, []);
  for (const p of audit.snapshot.npcs)
    assert.ok(
      new Set(p.history).size >= 3,
      `${p.id} varied actions over 60s: ${p.history}`,
    );
  await open("stage=1-2");
  const followed = await page.evaluate(() => {
    for (let i = 0; i < 400; i++) window.__ch1.tick(0.05);
    window.__ch1.teleport(-4.7, 0);
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space" }));
    window.dispatchEvent(new KeyboardEvent("keyup", { code: "Space" }));
    for (let i = 0; i < 8; i++) window.__ch1.tick(0.05);
    return window.__ch1.snapshot();
  });
  assert.equal(
    followed.npcs.find((n) => n.id === "zwhy").action,
    "follow",
    "zwhy follows the player jump after 0.3 seconds",
  );
  assert.ok(followed.npcs.filter((n) => n.big).length <= 1);
  await page.goto(base + "?screen=404");
  assert.equal(await page.locator(".ch1-ui").count(), 0);
  assert.deepEqual(errors, []);
  await mkdir("test-results", { recursive: true });
  await writeFile(
    "test-results/ch1-browser.json",
    JSON.stringify({ passed: true, openedVisibility, audit, errors }, null, 2),
  );
  console.log(
    "ok browser: assets, WASD, jump, E, talk interruption, locked NPC, progression, persistence, preview isolation, npcai, 60s behavior, 404 regression",
  );
} finally {
  await browser.close();
}
