import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { collide, NPCS, SPAWN, DOOR } from "../src/ch1Room/layout.js";
const root = new URL("../../", import.meta.url),
  asset = new URL("art/models/scenes/ch1-room-v5/", root);
const bytes = await readFile(new URL("ch1-room-v5.glb", asset));
assert.equal(bytes.readUInt32LE(0), 0x46546c67);
assert.equal(bytes.readUInt32LE(4), 2);
assert.equal(bytes.readUInt32LE(8), bytes.length);
const jsonLength = bytes.readUInt32LE(12),
  doc = JSON.parse(bytes.subarray(20, 20 + jsonLength)),
  binStart = 28 + jsonLength;
assert.ok(doc.images.length >= 4);
assert.ok(doc.extensionsUsed.includes("KHR_texture_transform"));
for (const image of doc.images) {
  assert.equal(
    image.uri,
    undefined,
    "standalone GLB must not depend on external image URLs",
  );
  const view = doc.bufferViews[image.bufferView];
  assert.ok(view.byteOffset + view.byteLength <= doc.buffers[0].byteLength);
  const png = bytes.subarray(
    binStart + view.byteOffset,
    binStart + view.byteOffset + view.byteLength,
  );
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  const source = image.name.startsWith("v3/")
    ? new URL("art/textures/ch1-v3/" + image.name.slice(3), root)
    : new URL("game/public/ch1/tex/" + image.name, root);
  assert.ok(
    png.equals(await readFile(source)),
    `${image.name} retains the original generated pixels`,
  );
}
for (const role of [
  "Architecture",
  "StallCover",
  "StallStock",
  "BossEntrance",
  "RecordFace",
  "StallSign",
  "StallLighting",
  "WallLight",
  "WallLightLeft",
  "Bench",
  "StageBoard",
  "DeskLighting",
])
  assert.ok(
    doc.nodes.some((n) => n.name === role),
    role + " must remain independently controllable",
  );
for (const mesh of doc.meshes)
  for (const prim of mesh.primitives) {
    const accessor = doc.accessors[prim.attributes.POSITION],
      view = doc.bufferViews[accessor.bufferView],
      start = binStart + (view.byteOffset || 0) + (accessor.byteOffset || 0);
    for (let i = 0; i < accessor.count * 3; i++)
      assert.ok(Number.isFinite(bytes.readFloatLE(start + i * 4)));
  }
const runtime = await readFile(
  new URL("game/public/ch1/models/ch1-room-v5.glb", root),
);
assert.equal(
  createHash("sha256").update(bytes).digest("hex"),
  createHash("sha256").update(runtime).digest("hex"),
);
const manifest = JSON.parse(
  await readFile(new URL("manifest.json", asset), "utf8"),
);
assert.equal(manifest.version, 5);
assert.equal(manifest.radius, 7.8);
assert.equal(manifest.practicalLights.length, 4);
assert.ok(
  doc.materials.some(
    (m) => m.name === "warmGlass" && m.emissiveFactor.some((v) => v > 0),
  ),
);
for (const target of [...NPCS, DOOR]) {
  let p = { ...SPAWN };
  for (
    let i = 0;
    i < 1000 && Math.hypot(target.x - p.x, target.z - p.z) > 3.2;
    i++
  ) {
    const dx = target.x - p.x,
      dz = target.z - p.z,
      d = Math.hypot(dx, dz);
    p = collide(
      p.x + (dx / d) * 0.05,
      p.z + (dz / d) * 0.05,
      manifest.colliders,
      0.42,
    );
  }
  assert.ok(
    Math.hypot(target.x - p.x, target.z - p.z) <= 3.4,
    `route to ${target.id || "exit"} must reach the interaction range`,
  );
}
console.log(
  "ok remodeled GLB structure, embedded generated PNGs, controllable parts, finite vertices, runtime copy and interaction routes",
);
