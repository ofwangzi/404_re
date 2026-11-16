import { chromium } from "@playwright/test";
import { mkdir, copyFile, writeFile } from "node:fs/promises";
const out = "review/u1";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [],
  base = process.env.GAME_URL || "http://localhost:5175/";
const stillViews = [
  ["01-default", "view=overview"],
  ["02-shop-open", "view=overview&stage=1-1"],
  ["03-chapter-complete", "view=overview&stage=1-B"],
  ["04-play", ""],
];
for (const [name, query] of process.env.CAPTURE_ONLY_VIDEO === "1"
  ? []
  : stillViews) {
  const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(base + "?ch1room=1&" + query);
  await page.waitForFunction(() => window.__ch1, { timeout: 60000 });
  await page.evaluate(() => window.__ch1.ready);
  if (query.includes("stage="))
    await page.evaluate(() => {
      // Finish the one-time opening reactions before the end-state review still.
      for (let i = 0; i < 600; i++) window.__ch1.tick(0.05);
    });
  await page.waitForTimeout(2000);
  // Scene review stills omit transient chat bubbles; the video retains the live UI.
  await page.addStyleTag({
    content: ".ch1-bubble { visibility: hidden !important; }",
  });
  await page.screenshot({ path: `${out}/${name}.png` });
  await context.close();
}
if (process.env.CAPTURE_ONLY_STILLS === "1") {
  await browser.close();
  console.log(JSON.stringify({ captured: out, errors, stillsOnly: true }));
  process.exit(0);
}
const context = await browser.newContext({
  viewport: { width: 1280, height: 800 },
  recordVideo: {
    dir: "test-results/video",
    size: { width: 1280, height: 800 },
  },
});
const page = await context.newPage();
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(base + "?ch1room=1&view=overview");
await page.waitForFunction(() => window.__ch1, { timeout: 60000 });
await page.evaluate(() => window.__ch1.ready);
await page.waitForTimeout(8000);
await page.keyboard.down("w");
await page.waitForTimeout(1700);
await page.keyboard.up("w");
await page.waitForTimeout(4000);
await page.keyboard.press("e");
await page.waitForTimeout(2000);
await page.keyboard.press("Escape");
await page.keyboard.press("Escape");
await page.keyboard.down("s");
await page.waitForTimeout(1700);
await page.keyboard.up("s");
await page.keyboard.down("a");
await page.waitForTimeout(1300);
await page.keyboard.up("a");
await page.waitForTimeout(6000);
await page.keyboard.down("d");
await page.waitForTimeout(1300);
await page.keyboard.up("d");
await page.waitForTimeout(4000);
const video = page.video();
await context.close();
await copyFile(await video.path(), `${out}/npc-behavior.webm`);
await writeFile(
  `${out}/capture.json`,
  JSON.stringify(
    {
      viewport: "1440x900",
      videoViewport: "1280x800",
      modelVersion: 5,
      stillsHideChatBubbles: true,
      errors,
    },
    null,
    2,
  ),
);
await browser.close();
console.log(JSON.stringify({ captured: out, errors }));
