// Editable scene model source, V5. Matches the user reference of 2026-11-15:
// square flagstones, taller brick wall, NEIL SHOP counter, bench, right-wall
// record board, left-wall stage board, entrance steps, scattered pots/cones.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mkdir, writeFile, copyFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  frameFor,
  modelPoint,
  ROOM_RADIUS,
  RESIDENT_HEIGHT,
  PLAYER_SCALE,
  PRACTICALS,
} from "../src/ch1Room/design.js";

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend?.();
    });
  }
};
const root = fileURLToPath(new URL("../../", import.meta.url));
const source = path.join(root, "art/models/scenes/ch1-room-v5");
const runtime = path.join(root, "game/public/ch1/models");
await mkdir(source, { recursive: true });
await mkdir(runtime, { recursive: true });
let seed = 40405;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const buckets = new Map(),
  materials = new Map(),
  colliders = [];
let architectureRole = "Architecture";
const materialDefs = {
  floor: {
    color: 0xcfc2da,
    roughness: 0.94,
    texture: "v3/stone-lavender-albedo.png",
  },
  stone: {
    color: 0xe6dfe9,
    roughness: 0.9,
    texture: "v3/stone-lavender-albedo.png",
  },
  darkStone: {
    color: 0x49424d,
    roughness: 0.96,
    texture: "v3/stone-lavender-albedo.png",
  },
  wood: { color: 0xf2dfc6, roughness: 0.78, texture: "v3/oak-wood-albedo.png" },
  violet: {
    color: 0xffffff,
    roughness: 0.98,
    texture: "v3/canvas-violet-albedo.png",
    doubleSide: true,
  },
  ivory: {
    color: 0xffffff,
    roughness: 0.98,
    texture: "v3/canvas-ivory-albedo.png",
    doubleSide: true,
  },
  metal: { color: 0xaaa2a2, roughness: 0.5, metalness: 0.5 },
  brass: { color: 0xb69458, roughness: 0.45, metalness: 0.65 },
  teal: { color: 0x6aaba6, roughness: 0.4, metalness: 0.15 },
  orange: { color: 0xe47d29, roughness: 0.65 },
  clay: { color: 0xb4653f, roughness: 0.8 },
  red: { color: 0x9f332a, roughness: 0.4 },
  paper: { color: 0xe3dbca, roughness: 0.94 },
  foliage: { color: 0x6f8644, roughness: 0.93 },
  screen: { color: 0xffffff, roughness: 0.86 },
  badge: {
    color: 0xffffff,
    roughness: 0.86,
    texture: "kezi/badge_color_albedo.png",
  },
  warmGlass: {
    color: 0xffe9ca,
    roughness: 0.55,
    emissive: 0xffc784,
    emissiveIntensity: 1.6,
  },
  lampShade: { color: 0x4a3c35, roughness: 0.42, metalness: 0.45 },
};
for (const [key, def] of Object.entries(materialDefs)) {
  const m = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: def.roughness,
    metalness: def.metalness || 0,
    vertexColors: true,
    side: def.doubleSide ? T.DoubleSide : T.FrontSide,
    emissive: def.emissive || 0,
    emissiveIntensity: def.emissiveIntensity || 0,
  });
  m.name = key;
  materials.set(key, m);
}
function add(
  geo,
  key,
  pos = [0, 0, 0],
  rot = [0, 0, 0],
  role = architectureRole,
  variation = 1,
  grain = false,
) {
  let g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv)
    g.setAttribute(
      "uv",
      new T.Float32BufferAttribute(
        new Float32Array(g.attributes.position.count * 2),
        2,
      ),
    );
  if (grain) {
    g.computeBoundingBox();
    const size = g.boundingBox.getSize(new T.Vector3());
    const axis = ["x", "y", "z"].sort((a, b) => size[b] - size[a])[0];
    const p = g.attributes.position,
      n = g.attributes.normal,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(p, i),
        normal = new T.Vector3().fromBufferAttribute(n, i);
      const other = axis === "y" ? (Math.abs(normal.x) > 0.5 ? "z" : "x") : "y";
      uv.setXY(i, v[axis] * 0.7, v[other] * 0.7);
    }
  }
  const matrix = new T.Matrix4().compose(
    new T.Vector3(...pos),
    new T.Quaternion().setFromEuler(new T.Euler(...rot)),
    new T.Vector3(1, 1, 1),
  );
  g.applyMatrix4(matrix);
  const frame = frameFor(role);
  g.translate(-frame.from[0], 0, -frame.from[1]);
  g.scale(...frame.scale);
  if (frame.yaw) g.rotateY(frame.yaw);
  g.translate(frame.to[0], 0, frame.to[1]);
  const color = new T.Color(materialDefs[key].color).multiplyScalar(variation),
    array = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < array.length; i += 3) {
    array[i] = color.r;
    array[i + 1] = color.g;
    array[i + 2] = color.b;
  }
  g.setAttribute("color", new T.BufferAttribute(array, 3));
  const id = role + "__" + key;
  if (!buckets.has(id)) buckets.set(id, []);
  buckets.get(id).push(g);
}
function box(
  name,
  w,
  h,
  d,
  x,
  y,
  z,
  key,
  bevel = 0.035,
  ry = 0,
  role = architectureRole,
  variation = 1,
) {
  add(
    new RoundedBoxGeometry(
      w,
      h,
      d,
      2,
      Math.min(bevel, w * 0.22, h * 0.22, d * 0.22),
    ),
    key,
    [x, y, z],
    [0, ry, 0],
    role,
    variation,
    key === "wood",
  );
}
function cylinder(
  rt,
  rb,
  h,
  x,
  y,
  z,
  key,
  role = architectureRole,
  segments = 20,
) {
  add(
    new T.CylinderGeometry(rt, rb, h, segments),
    key,
    [x, y, z],
    [0, 0, 0],
    role,
  );
}
function beam(from, to, r, key, role = architectureRole) {
  const a = new T.Vector3(...from),
    b = new T.Vector3(...to),
    d = b.clone().sub(a),
    geo = new T.CylinderGeometry(r, r, d.length(), 12);
  geo.applyQuaternion(
    new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      d.normalize(),
    ),
  );
  add(
    geo,
    key,
    a.clone().add(b).multiplyScalar(0.5).toArray(),
    [0, 0, 0],
    role,
  );
}
function tube(points, r, key, role = architectureRole) {
  add(
    new T.TubeGeometry(
      new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
      Math.max(12, points.length * 4),
      r,
      7,
      false,
    ),
    key,
    [0, 0, 0],
    [0, 0, 0],
    role,
  );
}
function solid(id, x, z, w, d) {
  const frame = frameFor(architectureRole),
    c = Math.cos(frame.yaw),
    s = Math.sin(frame.yaw),
    point = modelPoint(architectureRole, x, 0, z);
  colliders.push({
    id,
    x: point[0],
    z: point[2],
    w: Math.abs(w * c) + Math.abs(d * s),
    d: Math.abs(w * s) + Math.abs(d * c),
  });
}
function clip(poly, a, b, c) {
  const result = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length],
      dp = a * p[0] + b * p[1] - c,
      dq = a * q[0] + b * q[1] - c;
    if (dp <= 1e-8) result.push(p);
    if (dp < 0 !== dq < 0) {
      const t = dp / (dp - dq);
      result.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return result;
}
function surface(nu, nv, fn, key, role = architectureRole) {
  const positions = [],
    uv = [],
    indices = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      positions.push(...fn(i / nu, j / nv));
      uv.push(i / nu, j / nv);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        b = a + 1,
        c = a + nu + 1,
        d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  add(g, key, [0, 0, 0], [0, 0, 0], role);
}

// Square flagstone grid clipped by the circular room, real beveled grout.
const disk = Array.from({ length: 96 }, (_, i) => [
  Math.cos((i / 96) * Math.PI * 2) * 7.42,
  Math.sin((i / 96) * Math.PI * 2) * 7.42,
]);
const TILE = 1.55;
let tiles = 0;
for (let gx = -5; gx <= 5; gx++)
  for (let gz = -5; gz <= 5; gz++) {
    const cx = gx * TILE,
      cz = gz * TILE,
      h = TILE / 2;
    let poly = [
      [cx - h, cz - h],
      [cx + h, cz - h],
      [cx + h, cz + h],
      [cx - h, cz + h],
    ];
    for (const [a, b, c] of disk.map((p, i) => {
      const q = disk[(i + 1) % disk.length];
      return [q[1] - p[1], p[0] - q[0], p[0] * q[1] - q[0] * p[1]];
    })) {
      poly = clip(poly, a, b, c);
      if (!poly.length) break;
    }
    if (poly.length < 3) continue;
    const mx = poly.reduce((n, p) => n + p[0], 0) / poly.length,
      mz = poly.reduce((n, p) => n + p[1], 0) / poly.length;
    poly = poly.map((p) => [
      mx + (p[0] - mx) * 0.955,
      mz + (p[1] - mz) * 0.955,
    ]);
    const shape = new T.Shape(poly.map(([x, z]) => new T.Vector2(x, -z)));
    const geo = new T.ExtrudeGeometry(shape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.025,
      bevelSegments: 2,
      steps: 1,
    });
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, -0.098, 0);
    const uv = geo.attributes.uv,
      pos = geo.attributes.position;
    for (let k = 0; k < uv.count; k++)
      uv.setXY(k, pos.getX(k) * 0.33, pos.getZ(k) * 0.33);
    add(geo, "floor", [0, 0, 0], [0, 0, 0], "Floor", 0.92 + random() * 0.14);
    tiles++;
  }
cylinder(7.9, 7.95, 0.52, 0, -0.34, 0, "stone", "Architecture", 96);

// Masonry: three courses at the back, two mid, one at the front; entrance gap.
const WALL_R = 7.55,
  EXIT_A = Math.atan2(-6.1, 4.3);
const rowsAt = (z) => (z < -2 ? 3 : z < 2.5 ? 2 : 1);
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
let wallBlocks = 0;
for (let row = 0; row < 3; row++)
  for (let i = 0; i < 48; i++) {
    const a = ((i + (row % 2) * 0.5) / 48) * Math.PI * 2,
      x = Math.cos(a) * WALL_R,
      z = Math.sin(a) * WALL_R;
    if (row >= rowsAt(z)) continue;
    if (Math.abs(angleDiff(a, EXIT_A)) < 0.16) continue;
    if (z > 6.9 && Math.abs(x) < 1.5) continue;
    box(
      "wall",
      1.0,
      0.78,
      0.6,
      x,
      0.39 + row * 0.8,
      z,
      "stone",
      0.05,
      -a - Math.PI / 2,
      "Architecture",
      0.9 + random() * 0.13,
    );
    wallBlocks++;
  }
for (let i = 0; i < 48; i++) {
  const a = (i / 48) * Math.PI * 2,
    x = Math.cos(a) * WALL_R,
    z = Math.sin(a) * WALL_R;
  if (z > 6.9 && Math.abs(x) < 1.5) continue;
  box(
    "coping",
    1.02,
    0.22,
    0.78,
    x,
    rowsAt(z) * 0.8 + 0.09,
    z,
    "stone",
    0.05,
    -a - Math.PI / 2,
  );
}
// Entrance steps at the front gap.
box("threshold", 3.0, 0.16, 1.1, 0, -0.03, 7.5, "stone", 0.04);
box("step lower", 3.0, 0.16, 1.1, 0, -0.21, 8.4, "stone", 0.04);
for (const x of [-1.62, 1.62])
  box("step cheek", 0.3, 0.55, 2.3, x, 0.02, 7.9, "stone", 0.05);
const startLine = new T.PlaneGeometry(1.9, 0.13);
add(startLine, "ivory", [0, 0.012, 4.6], [-Math.PI / 2, 0, 0]);

// Merchant counter with NEIL SHOP sign, goods and striped canopy.
architectureRole = "Stall";
for (let i = 0; i < 4; i++)
  box(
    "counter plank",
    3.0,
    0.22,
    1.05,
    0,
    0.16 + i * 0.24,
    0,
    "wood",
    0.025,
    0,
    "Stall",
    0.9 + i * 0.03,
  );
box("countertop", 3.2, 0.14, 1.2, 0, 1.06, 0, "wood", 0.045);
for (const x of [-1.5, 1.5])
  for (const z of [-0.55, 0.55]) {
    // Post tops stay just under the sagging canopy cloth at their depth.
    const height = z < 0 ? 3.12 : 2.94;
    box(
      "corner post",
      0.15,
      height,
      0.15,
      x,
      height / 2 + 0.09,
      z,
      "wood",
      0.03,
    );
    if (z < 0)
      beam([x, 2.6, z], [x + (x < 0 ? 0.5 : -0.5), 3.15, z], 0.055, "wood");
  }
box("sign frame", 1.5, 0.42, 0.06, 0, 0.78, 0.62, "wood", 0.02);
add(
  new T.PlaneGeometry(1.4, 0.34),
  "screen",
  [0, 0.78, 0.66],
  [0, 0, 0],
  "StallSign",
);
solid("counter", 0, 0, 3.2, 1.2);
for (let stripe = 0; stripe < 8; stripe++) {
  const x0 = -1.6 + stripe * 0.4,
    key = stripe % 2 ? "ivory" : "violet";
  surface(
    5,
    16,
    (u, v) => [
      x0 + u * 0.4,
      3.3 -
        0.25 * v -
        0.08 * Math.sin(v * Math.PI) +
        0.015 * Math.cos((stripe + u) * Math.PI * 2),
      -0.75 + v * 1.5,
    ],
    key,
  );
  surface(
    10,
    3,
    (u, v) => [
      x0 + u * 0.4,
      3.05 - v * (0.2 + 0.05 * Math.sin(u * Math.PI)),
      0.75 + 0.02 * Math.sin(u * Math.PI),
    ],
    key,
  );
  for (const u of [0.1, 0.9])
    cylinder(0.026, 0.026, 0.025, x0 + u * 0.4, 3.06, 0.76, "brass");
}
// Closed-state drape over the counter; goods replace it after opening.
surface(
  40,
  30,
  (u, v) => {
    const x = -1.6 + u * 3.2,
      front = v > 0.6 ? (v - 0.6) / 0.4 : 0;
    return [
      x,
      1.16 - front * 0.55 + Math.sin(u * Math.PI * 14) * (0.015 + 0.03 * front),
      -0.6 + Math.min(v / 0.6, 1) * 1.22 + 0.04 * Math.sin(front * Math.PI),
    ];
  },
  "violet",
  "StallCover",
);
for (let i = 0; i < 3; i++) {
  box(
    "goods crate",
    0.6,
    0.32,
    0.46,
    -0.95 + i * 0.95,
    1.29,
    -0.12,
    "wood",
    0.025,
    0,
    "StallStock",
    0.82 + i * 0.08,
  );
  box(
    "goods interior",
    0.5,
    0.09,
    0.36,
    -0.95 + i * 0.95,
    1.45,
    -0.12,
    i === 1 ? "violet" : "teal",
    0.02,
    0,
    "StallStock",
  );
}
cylinder(0.08, 0.08, 0.3, -0.42, 1.28, 0.3, "teal", "StallStock");
cylinder(0.07, 0.07, 0.26, 0.12, 1.26, 0.32, "red", "StallStock");
box(
  "goods box",
  0.3,
  0.18,
  0.24,
  0.62,
  1.22,
  0.3,
  "paper",
  0.02,
  0,
  "StallStock",
);

// Wooden bench with backrest; replaces the stool.
architectureRole = "Bench";
box("bench seat", 1.8, 0.12, 0.55, 0, 0.45, 0, "wood", 0.035);
for (const x of [-0.8, 0.8])
  for (const z of [-0.22, 0.22])
    box("bench leg", 0.09, 0.45, 0.09, x, 0.225, z, "wood", 0.015);
for (const x of [-0.8, 0.8])
  box("back post", 0.09, 0.95, 0.09, x, 0.475, -0.26, "wood", 0.015);
for (const y of [0.72, 0.92])
  box("back slat", 1.8, 0.09, 0.05, 0, y, -0.26, "wood", 0.02);
solid("bench", 0, 0, 1.8, 0.6);

// Basketball hoop on the back wall, right of the stall.
architectureRole = "Basketball";
box("backboard", 1.7, 1.15, 0.12, -1.7, 2.95, -7.35, "stone", 0.05);
for (const x of [-2.5, -0.9])
  box("board edge", 0.04, 1.05, 0.03, x, 2.95, -7.28, "ivory", 0.009);
for (const y of [2.42, 3.48])
  box("board edge", 1.66, 0.04, 0.03, -1.7, y, -7.28, "ivory", 0.009);
for (const x of [-1.97, -1.43])
  box("target rectangle", 0.025, 0.36, 0.02, x, 2.88, -7.28, "ivory", 0.005);
for (const y of [2.7, 3.06])
  box("target rectangle", 0.56, 0.025, 0.02, -1.7, y, -7.28, "ivory", 0.005);
add(
  new T.TorusGeometry(0.4, 0.045, 9, 36),
  "orange",
  [-1.7, 2.6, -6.95],
  [Math.PI / 2, 0, 0],
);
beam([-1.7, 2.6, -7.29], [-1.7, 2.6, -7.0], 0.07, "metal");
for (const [r, y] of [
  [0.36, 2.44],
  [0.3, 2.3],
  [0.24, 2.16],
])
  add(
    new T.TorusGeometry(r, 0.012, 6, 24),
    "ivory",
    [-1.7, y, -6.95],
    [Math.PI / 2, 0, 0],
  );
for (let i = 0; i < 6; i++) {
  const a = (i / 6) * Math.PI * 2;
  beam(
    [-1.7 + Math.cos(a) * 0.38, 2.56, -6.95 + Math.sin(a) * 0.38],
    [-1.7 + Math.cos(a) * 0.24, 2.16, -6.95 + Math.sin(a) * 0.24],
    0.01,
    "ivory",
  );
}

// Recessed exit at the back-right, angled toward the room center.
architectureRole = "ExitStructure";
// Clear opening 2.7 high: the chapter-1 player stands 2.28 tall.
for (const x of [-1.02, 1.02])
  box("exit jamb", 0.3, 2.8, 0.7, x, 1.4, 0, "stone", 0.06);
box("exit lintel", 2.35, 0.3, 0.8, 0, 2.85, 0, "stone", 0.06);
for (const x of [-0.88, 0.88])
  box("inside wall", 0.12, 2.75, 1.8, x, 1.375, -0.95, "darkStone", 0.02);
box("inside ceiling", 1.8, 0.12, 1.8, 0, 2.75, -0.95, "darkStone", 0.02);
box("passage floor", 1.8, 0.08, 1.9, 0, -0.03, -0.95, "darkStone", 0.015);
box("passage darkness", 1.8, 2.75, 0.12, 0, 1.375, -1.85, "darkStone", 0.005);
box("left wall infill", 0.4, 2.75, 1.5, -1.1, 1.375, -0.8, "stone", 0.035);
box("right wall infill", 0.6, 2.75, 1.5, 1.2, 1.375, -0.8, "stone", 0.035);
solid("door-left", -1.02, 0, 0.3, 0.7);
solid("door-right", 1.02, 0, 0.3, 0.7);
solid("door-left-infill", -1.1, -0.8, 0.4, 1.5);
solid("door-right-infill", 1.2, -0.8, 0.6, 1.5);
architectureRole = "BossEntrance";
box(
  "boss door",
  1.55,
  2.5,
  0.08,
  0,
  1.25,
  0,
  "darkStone",
  0.03,
  0,
  "BossEntrance",
);
for (const x of [-0.88, 0.88])
  box(
    "boss frame",
    0.2,
    2.6,
    0.3,
    x,
    1.3,
    0.05,
    "stone",
    0.03,
    0,
    "BossEntrance",
  );
box(
  "boss lintel",
  1.95,
  0.2,
  0.3,
  0,
  2.6,
  0.05,
  "stone",
  0.03,
  0,
  "BossEntrance",
);

// Record board on the right wall; stage board on the left wall.
architectureRole = "RecordBoard";
box("record frame", 1.9, 1.05, 0.12, 0, 1.9, 0, "stone", 0.07);
for (const x of [-0.6, 0.6])
  box("record bracket", 0.12, 0.12, 0.2, x, 1.9, -0.12, "metal", 0.02);
add(
  new T.PlaneGeometry(1.72, 0.88),
  "screen",
  [0, 1.9, 0.075],
  [0, 0, 0],
  "RecordFace",
);
solid("record-board", 0, 0, 0.4, 0.3);
architectureRole = "StageBoard";
box("stage frame", 1.7, 1.0, 0.12, 0, 1.9, 0, "darkStone", 0.06);
box("stage header", 1.4, 0.14, 0.02, 0, 2.22, 0.07, "ivory", 0.005);
for (let i = 0; i < 4; i++)
  box(
    "stage row",
    1.4,
    0.07,
    0.02,
    0,
    2.02 - i * 0.18,
    0.07,
    i % 2 ? "teal" : "paper",
    0.005,
  );
solid("stage-board", 0, 0, 0.4, 0.3);
architectureRole = "StageSign";
cylinder(0.05, 0.07, 1.0, 0, 0.5, 0, "metal");
box("1-1 board", 0.6, 0.42, 0.06, 0, 1.15, 0, "orange", 0.03);
for (const x of [-0.12, 0.12])
  box("1-1 dash", 0.14, 0.06, 0.02, x, 1.15, 0.04, "ivory", 0.005);
solid("stage-sign", 0, 0, 0.3, 0.3);

// Civil-service workstation against the right wall, front facing the room.
architectureRole = "Workstation";
for (const x of [-0.7, 0.7])
  for (const z of [-0.32, 0.32])
    box("desk leg", 0.12, 1.04, 0.12, x, 0.52, z, "wood", 0.025);
box("desk top", 1.9, 0.16, 1.02, 0, 1.12, 0, "wood", 0.045);
for (let i = 0; i < 2; i++) {
  box("drawer", 0.74, 0.23, 0.18, 0, 0.88 - i * 0.25, 0.43, "wood", 0.022);
  box(
    "drawer pull",
    0.19,
    0.045,
    0.07,
    0,
    0.88 - i * 0.25,
    0.55,
    "brass",
    0.018,
  );
}
solid("desk", 0, 0, 1.9, 1.02);
cylinder(0.14, 0.14, 0.48, -0.55, 1.43, -0.16, "teal");
cylinder(0.145, 0.145, 0.075, -0.55, 1.71, -0.16, "metal");
cylinder(0.12, 0.12, 0.035, -0.55, 1.75, -0.16, "teal");
for (let i = 0; i < 7; i++)
  box(
    "paper sheets",
    0.62,
    0.026,
    0.49,
    0.05 + (i % 2) * 0.022,
    1.225 + i * 0.03,
    -0.1,
    "paper",
    0.006,
    ((i % 3) - 1) * 0.025,
  );
box("stamp base", 0.24, 0.07, 0.23, 0.61, 1.25, 0.07, "metal", 0.025);
cylinder(0.055, 0.09, 0.15, 0.61, 1.36, 0.07, "red");
add(new T.SphereGeometry(0.085, 16, 10), "red", [0.61, 1.44, 0.07]);
tube(
  [
    [-0.2, 1.1, 0.5],
    [-0.28, 0.95, 0.52],
    [-0.25, 0.75, 0.52],
    [-0.2, 0.65, 0.52],
  ],
  0.025,
  "teal",
);
box("badge backing", 0.31, 0.4, 0.025, -0.2, 0.59, 0.52, "ivory", 0.02);
add(new T.PlaneGeometry(0.265, 0.35), "badge", [-0.2, 0.59, 0.54]);

architectureRole = "PullUpBar";
for (const z of [-0.7, 0.7]) {
  cylinder(0.065, 0.085, 2.6, 0, 1.3, z, "metal");
  box("bar base", 0.65, 0.13, 0.48, 0, 0.065, z, "metal", 0.045);
  for (const dx of [-0.22, 0.22])
    cylinder(0.025, 0.025, 0.035, dx, 0.15, z, "brass");
  solid("bar", 0, z, 0.65, 0.48);
}
beam([0, 2.6, -0.7], [0, 2.6, 0.7], 0.08, "metal");
architectureRole = "Cones";
for (const [x, z] of [
  [0.9, -0.9],
  [2.7, -2.3],
  [3.6, 0.9],
]) {
  box("cone foot", 0.43, 0.085, 0.43, x, 0.0425, z, "orange", 0.05);
  cylinder(0.035, 0.17, 0.4, x, 0.285, z, "orange");
  cylinder(0.09, 0.115, 0.085, x, 0.26, z, "ivory");
  solid("cone", x, z, 0.38, 0.38);
}

function leaf(x, y, z, size, angle = 0) {
  const g = new T.SphereGeometry(1, 7, 5);
  g.scale(size * 0.42, size, size * 0.12);
  g.rotateZ(-0.6);
  g.rotateY(angle);
  add(g, "foliage", [x, y, z], [0, 0, 0], "Plants", 0.75 + random() * 0.35);
}
// Potted shrubs spaced around the wall, like the reference.
architectureRole = "Plants";
for (const [px, pz] of [
  [-6.7, 0.9],
  [-3.0, -6.2],
  [1.5, -6.8],
  [5.6, -4.2],
  [5.9, 3.6],
  [4.8, 4.6],
  [-4.8, 4.6],
]) {
  cylinder(0.22, 0.3, 0.42, px, 0.21, pz, "clay");
  solid("plant-pot", px, pz, 0.6, 0.6);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    beam(
      [px, 0.37, pz],
      [px + Math.sin(a) * 0.2, 0.85 + random() * 0.25, pz + Math.cos(a) * 0.2],
      0.013,
      "foliage",
    );
    leaf(
      px + Math.sin(a) * 0.24,
      0.88 + random() * 0.25,
      pz + Math.cos(a) * 0.24,
      0.2,
      a,
    );
  }
}
const vine = [];
for (let i = 0; i < 12; i++) {
  const p = modelPoint("ExitStructure", 1.3, 2.6 - i * 0.16, 0.3);
  vine.push([p[0] + Math.sin(i * 0.8) * 0.1, p[1], p[2]]);
  if (i % 2 === 0) {
    leaf(p[0] + 0.1, p[1], p[2] + 0.07, 0.15, 0.6);
    leaf(p[0] - 0.1, p[1] - 0.1, p[2] + 0.07, 0.13, -0.8);
  }
}
tube(vine, 0.018, "foliage");
for (let i = 0; i < 22; i++) {
  const a = random() * Math.PI * 2,
    r = 6.9 + random() * 0.25;
  if (Math.sin(a) > 0.85 && Math.abs(Math.cos(a)) < 0.35) continue;
  for (let j = 0; j < 3; j++)
    leaf(
      Math.cos(a) * r + (random() - 0.5) * 0.15,
      0.025,
      Math.sin(a) * r + (random() - 0.5) * 0.15,
      0.055 + random() * 0.035,
      random() * Math.PI,
    );
}

// Practical fixtures; runtime attaches the actual lights from design.js.
architectureRole = "StallLighting";
box("concealed strip housing", 3.0, 0.09, 0.16, 0, 3.06, 0.62, "wood", 0.018);
box("strip diffuser", 2.8, 0.035, 0.13, 0, 3.0, 0.62, "warmGlass", 0.008);

function sconce(role) {
  architectureRole = role;
  box("sconce wall plate", 0.23, 0.48, 0.08, 0, 2.2, 0, "brass", 0.07);
  tube(
    [
      [0, 2.34, 0.03],
      [0, 2.51, 0.26],
      [0, 2.33, 0.43],
    ],
    0.037,
    "brass",
  );
  cylinder(0.15, 0.15, 0.36, 0, 2.07, 0.43, "warmGlass");
  cylinder(0.17, 0.17, 0.065, 0, 2.285, 0.43, "brass");
  cylinder(0.17, 0.12, 0.065, 0, 1.855, 0.43, "brass");
}
sconce("WallLight");
sconce("WallLightLeft");

architectureRole = "DeskLighting";
cylinder(0.14, 0.16, 0.045, 0.65, 1.225, -0.32, "lampShade");
tube(
  [
    [0.65, 1.25, -0.32],
    [0.65, 1.72, -0.32],
    [0.49, 1.91, -0.26],
    [0.28, 1.87, -0.16],
  ],
  0.025,
  "brass",
);
cylinder(0.08, 0.21, 0.22, 0.28, 1.78, -0.16, "lampShade");
cylinder(0.18, 0.18, 0.018, 0.28, 1.662, -0.16, "warmGlass");

const scene = new T.Scene();
scene.name = "CH1_Room_V5";
const roles = new Map();
for (const [id, list] of buckets) {
  const [role, key] = id.split("__");
  if (!roles.has(role)) {
    const group = new T.Group();
    group.name = role;
    roles.set(role, group);
    scene.add(group);
  }
  const geo = mergeGeometries(list, false);
  const mesh = new T.Mesh(geo, materials.get(key));
  mesh.name = id;
  mesh.castShadow = mesh.receiveShadow = true;
  roles.get(role).add(mesh);
  list.forEach((g) => g.dispose());
}
const raw = Buffer.from(
  await new GLTFExporter().parseAsync(scene, {
    binary: true,
    onlyVisible: false,
  }),
);
// Package original generated PNG bytes into the GLB; no image resampling.
const jsonLength = raw.readUInt32LE(12),
  doc = JSON.parse(raw.subarray(20, 20 + jsonLength).toString()),
  binStart = 20 + jsonLength + 8;
let bin = raw.subarray(binStart, binStart + raw.readUInt32LE(binStart - 8));
doc.images = [];
doc.textures = [];
doc.samplers = [
  { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 },
];
doc.extensionsUsed = [
  ...new Set([...(doc.extensionsUsed || []), "KHR_texture_transform"]),
];
const textureIndices = new Map();
for (const m of doc.materials) {
  const file = materialDefs[m.name]?.texture;
  if (!file) continue;
  if (!textureIndices.has(file)) {
    const imagePath = file.startsWith("v3/")
      ? path.join(root, "art/textures/ch1-v3", path.basename(file))
      : path.join(root, "game/public/ch1/tex", file);
    const image = await readFile(imagePath),
      pad = Buffer.alloc((4 - (bin.length % 4)) % 4);
    bin = Buffer.concat([bin, pad]);
    const view = doc.bufferViews.length;
    doc.bufferViews.push({
      buffer: 0,
      byteOffset: bin.length,
      byteLength: image.length,
    });
    bin = Buffer.concat([bin, image]);
    const index = doc.images.length;
    doc.images.push({ bufferView: view, mimeType: "image/png", name: file });
    doc.textures.push({ sampler: 0, source: index });
    textureIndices.set(file, index);
  }
  m.pbrMetallicRoughness.baseColorTexture = {
    index: textureIndices.get(file),
    extensions: { KHR_texture_transform: { offset: [0, 1], scale: [1, -1] } },
  };
}
doc.buffers[0].byteLength = bin.length;
let json = Buffer.from(JSON.stringify(doc));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
bin = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
const header = Buffer.alloc(12),
  jsonHeader = Buffer.alloc(8),
  binHeader = Buffer.alloc(8);
header.writeUInt32LE(0x46546c67);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + json.length + bin.length, 8);
jsonHeader.writeUInt32LE(json.length);
jsonHeader.writeUInt32LE(0x4e4f534a, 4);
binHeader.writeUInt32LE(bin.length);
binHeader.writeUInt32LE(0x004e4942, 4);
const binary = Buffer.concat([header, jsonHeader, json, binHeader, bin]);
const glb = path.join(source, "ch1-room-v5.glb");
await writeFile(glb, Buffer.from(binary));
await copyFile(glb, path.join(runtime, "ch1-room-v5.glb"));
const manifest = {
  version: 5,
  reference: "用户参考图 2026-11-15（方砖地面 / NEIL SHOP / 长椅 / 入口台阶）",
  model: "ch1-room-v5.glb",
  embeddedTextures: doc.images.length,
  radius: ROOM_RADIUS,
  residentHeight: RESIDENT_HEIGHT,
  playerScale: PLAYER_SCALE,
  practicalLights: PRACTICALS,
  portal: {
    position: modelPoint("ExitStructure", 0, 1.35, -1.7),
    width: 1.7,
    height: 2.7,
  },
  floorTiles: tiles,
  wallBlocks,
  meshCount: buckets.size,
  triangles: [...roles.values()].reduce(
    (n, g) =>
      n +
      g.children.reduce(
        (n, o) => n + o.geometry.attributes.position.count / 3,
        0,
      ),
    0,
  ),
  roles: [...roles.keys()],
  materials: materialDefs,
  colliders,
  workstation: { x: 6.15, z: -0.7 },
};
await writeFile(
  path.join(source, "manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
await writeFile(
  path.join(runtime, "manifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
await writeFile(
  path.join(root, "game/src/ch1Room/modelManifest.json"),
  JSON.stringify(manifest, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    model: glb,
    bytes: binary.byteLength,
    tiles,
    wallBlocks,
    meshes: buckets.size,
    triangles: manifest.triangles,
  }),
);
