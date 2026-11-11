import { cp, mkdir, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = fileURLToPath(new URL("../../", import.meta.url));
const target = path.join(root, "game/public/ch1");
await mkdir(path.join(target, "npc"), { recursive: true });
for (const name of ["信仰尼尔", "老张", "zwhy", "稞子哥"])
  await cp(
    path.join(root, `art/models/npc/${name}.glb`),
    path.join(target, `npc/${name}.glb`),
  );
async function copyTree(source, dest) {
  await mkdir(dest, { recursive: true });
  for (const e of await readdir(source, { withFileTypes: true })) {
    if (e.isDirectory())
      await copyTree(path.join(source, e.name), path.join(dest, e.name));
    else if (e.name.endsWith(".png") && !/总览|预览/.test(e.name))
      await cp(path.join(source, e.name), path.join(dest, e.name));
  }
}
await copyTree(
  path.join(root, "art/reference/第一章房间/贴图分层"),
  path.join(target, "tex"),
);
console.log("Synced approved chapter-one runtime assets.");
await copyTree(
  path.join(root, "art/textures/ch1-v3"),
  path.join(target, "tex/v3"),
);
await mkdir(path.join(target, "models"), { recursive: true });
await cp(
  path.join(root, "art/models/scenes/ch1-room-v4/ch1-room-v4.glb"),
  path.join(target, "models/ch1-room-v4.glb"),
);
