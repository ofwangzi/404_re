// Editable scene model source. Coordinates match the game's X/right, Y/up, Z/front.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mkdir, writeFile, copyFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { frameFor, modelPoint, ROOM_RADIUS, RESIDENT_HEIGHT, PLAYER_SCALE, PRACTICALS } from "../src/ch1Room/design.js";

globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((result) => {
      this.result = result;
      this.onloadend?.();
    });
  }
};
const root = fileURLToPath(new URL("../../", import.meta.url));
const source = path.join(root, "art/models/scenes/ch1-room-v4");
const runtime = path.join(root, "game/public/ch1/models");
await mkdir(source, { recursive: true });
await mkdir(runtime, { recursive: true });
let seed = 40403;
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
    color: 0xb6a4c8,
    roughness: 0.94,
    texture: "v3/stone-lavender-albedo.png",
  },
  stone: {
    color: 0xe3dce4,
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
  red: { color: 0x9f332a, roughness: 0.4 },
  paper: { color: 0xe3dbca, roughness: 0.94 },
  foliage: { color: 0x6f8644, roughness: 0.93 },
  screen: { color: 0xffffff, roughness: 0.86 },
  badge: {
    color: 0xffffff,
    roughness: 0.86,
    texture: "kezi/badge_color_albedo.png",
  },
  warmGlass: { color: 0xffe9ca, roughness: 0.55, emissive: 0xffc784, emissiveIntensity: 1.6 },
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
  const point = modelPoint(architectureRole, x, 0, z), frame = frameFor(architectureRole);
  colliders.push({ id, x: point[0], z: point[2], w: w * frame.scale[0], d: d * frame.scale[2] });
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

// Convex, individually beveled flagstones. Geometry, not painted black grout lines.
const disk = Array.from({ length: 96 }, (_, i) => [
  Math.cos((i / 96) * Math.PI * 2) * 9.38,
  Math.sin((i / 96) * Math.PI * 2) * 9.38,
]);
const sites = [];
for (let z = -10; z <= 10; z += 2.4)
  for (let x = -10; x <= 10; x += 2.4) {
    const p = [x + (random() - 0.5) * 1.0, z + (random() - 0.5) * 1.0];
    if (Math.hypot(...p) < 10.8) sites.push(p);
  }
let tiles = 0;
for (let i = 0; i < sites.length; i++) {
  const p = sites[i];
  let poly = disk.map((p) => p.slice());
  for (let j = 0; j < sites.length && poly.length; j++) {
    if (i === j) continue;
    const q = sites[j];
    poly = clip(
      poly,
      q[0] - p[0],
      q[1] - p[1],
      (q[0] ** 2 + q[1] ** 2 - p[0] ** 2 - p[1] ** 2) / 2,
    );
  }
  if (poly.length < 3) continue;
  const cx = poly.reduce((n, p) => n + p[0], 0) / poly.length,
    cz = poly.reduce((n, p) => n + p[1], 0) / poly.length;
  poly = poly.map((p) => [cx + (p[0] - cx) * 0.965, cz + (p[1] - cz) * 0.965]);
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
  add(
    geo,
    "floor",
    [0, 0, 0],
    [0, 0, 0],
    "Floor",
    0.88 + random() * 0.18,
  );
  tiles++;
}
cylinder(9.9, 9.95, 0.52, 0, -0.34, 0, "stone", "Architecture", 96);

// Staggered masonry courses and coping stones; an actual opening at the exit.
let wallBlocks = 0;
for (let row = 0; row < 5; row++)
  for (let i = 0; i < 40; i++) {
    const a = ((i + (row % 2) * 0.5) / 40) * Math.PI * 2,
      x = Math.cos(a) * 9.62,
      z = Math.sin(a) * 9.62;
    const back = z < 1.05;
    if (!back && row > 0) continue;
    const h = back ? 0.72 : 0.38,
      y = back ? 0.38 + row * 0.74 : 0.17;
    if (back && x > 4.3 && x < 5.7 && z < -6 && row < 4) continue;
    box(
      "wall",
      1.48,
      h,
      0.65,
      x,
      y,
      z,
      "stone",
      0.065,
      -a - Math.PI / 2,
      "Architecture",
      0.88 + random() * 0.15,
    );
    wallBlocks++;
  }
for (let i = 0; i < 40; i++) {
  const a = (i / 40) * Math.PI * 2,
    x = Math.cos(a) * 9.62,
    z = Math.sin(a) * 9.62,
    back = z < 1.05;
  box(
    "coping",
    1.51,
    0.22,
    0.82,
    x,
    back ? 3.86 : 0.46,
    z,
    "stone",
    0.055,
    -a - Math.PI / 2,
  );
  if (!back) {
    if (i % 2 === 0)
      box("rail post", 0.12, 0.8, 0.12, x, 0.81, z, "ivory", 0.025);
    const a2 = ((i + 1) / 40) * Math.PI * 2;
    beam(
      [x, 1.12, z],
      [Math.cos(a2) * 9.62, 1.12, Math.sin(a2) * 9.62],
      0.035,
      "ivory",
    );
  }
}

// Merchant counter: separate boards, posts, braces, brass fixings, curved canopy.
architectureRole = "Stall";
for (let i = 0; i < 4; i++)
  box(
    "counter plank",
    3.1,
    0.23,
    1.08,
    -6,
    0.17 + i * 0.24,
    -5.5,
    "wood",
    0.025,
    0,
    "Stall",
    0.9 + i * 0.03,
  );
box("countertop", 3.3, 0.15, 1.25, -6, 1.15, -5.5, "wood", 0.045);
for (const x of [-7.5, -4.5])
  for (const z of [-6.0, -5.0]) {
    const height = z < -5.5 ? 3.65 : 3.43;
    box("corner post", 0.15, height, 0.15, x, height / 2 + 0.09, z, "wood", 0.03);
    if (z < -5.5)
      beam([x, 2.85, z], [x + (x < -6 ? 0.55 : -0.55), 3.45, z], 0.055, "wood");
    cylinder(0.045, 0.045, 0.035, x, 3.37, z + 0.1, "brass");
  }
solid("counter", -6, -5.5, 3.3, 1.25);
architectureRole = "Stool";
box("seat", 0.62, 0.13, 0.62, -4.15, 0.48, -5.6, "wood", 0.035);
for (const x of [-4.37, -3.93])
  for (const z of [-5.82, -5.38])
    box("stool leg", 0.085, 0.46, 0.085, x, 0.23, z, "wood", 0.015);
solid("stool", -4.15, -5.6, 0.62, 0.62);
architectureRole = "Stall";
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
for (let stripe = 0; stripe < 8; stripe++) {
  const x0 = -7.67 + stripe * 0.4175,
    key = stripe % 2 ? "ivory" : "violet";
  surface(
    5,
    16,
    (u, v) => [
      x0 + u * 0.4175,
      3.73 -
        0.27 * v -
        0.09 * Math.sin(v * Math.PI) +
        0.018 * Math.cos((stripe + u) * Math.PI * 2),
      -6.35 + v * 1.45,
    ],
    key,
  );
  surface(
    10,
    3,
    (u, v) => [
      x0 + u * 0.4175,
      3.46 - v * (0.22 + 0.06 * Math.sin(u * Math.PI)),
      -4.9 + 0.022 * Math.sin(u * Math.PI),
    ],
    key,
  );
  for (const u of [0.1, 0.9])
    cylinder(0.026, 0.026, 0.025, x0 + u * 0.4175, 3.48, -4.89, "brass");
}
// Drape top bends into the front hanging section; pleats are real vertices.
surface(
  44,
  36,
  (u, v) => {
    const x = -7.62 + u * 3.24,
      front = v > 0.57 ? (v - 0.57) / 0.43 : 0;
    return [
      x,
      1.255 -
        front * 0.94 +
        Math.sin(u * Math.PI * 15) * (0.018 + 0.035 * front),
      -6.16 + Math.min(v / 0.57, 1) * 1.31 + 0.055 * Math.sin(front * Math.PI),
    ];
  },
  "violet",
  "StallCover",
);
for (const side of [-1, 1])
  surface(
    22,
    14,
    (u, v) => [
      -6 + side * (1.62 + 0.025 * Math.sin(v * Math.PI * 5)),
      1.24 - v * 0.94,
      -6.16 + u * 1.31 + 0.025 * Math.sin(v * Math.PI * 6),
    ],
    "violet",
    "StallCover",
  );
for (let i = 0; i < 3; i++) {
  box(
    "goods crate",
    0.63,
    0.35,
    0.5,
    -6.85 + i * 0.82,
    1.4,
    -5.55,
    "wood",
    0.025,
    0,
    "StallStock",
    0.82 + i * 0.08,
  );
  box(
    "goods interior",
    0.52,
    0.1,
    0.39,
    -6.85 + i * 0.82,
    1.57,
    -5.55,
    i === 1 ? "violet" : "teal",
    0.02,
    0,
    "StallStock",
  );
}
box(
  "price frame",
  0.63,
  0.77,
  0.09,
  -7.26,
  1.31,
  -4.72,
  "wood",
  0.025,
  0,
  "Stall",
);
box(
  "blank price surface",
  0.51,
  0.65,
  0.015,
  -7.26,
  1.31,
  -4.66,
  "paper",
  0.005,
);

// Basketball backboard, brackets, rim with visible metal thickness.
architectureRole = "Basketball";
box("backboard", 1.8, 1.28, 0.13, -1.15, 3.02, -9.12, "stone", 0.05);
for (const x of [-2.02, -0.28])
  box("board edge", 0.04, 1.16, 0.03, x, 3.02, -9.035, "ivory", 0.009);
for (const y of [2.45, 3.6])
  box("board edge", 1.76, 0.04, 0.03, -1.15, y, -9.035, "ivory", 0.009);
for (const x of [-1.45, -0.85])
  box("target rectangle", 0.025, 0.4, 0.02, x, 2.94, -9.035, "ivory", 0.005);
for (const y of [2.74, 3.14])
  box("target rectangle", 0.62, 0.025, 0.02, -1.15, y, -9.035, "ivory", 0.005);
add(
  new T.TorusGeometry(0.4, 0.045, 9, 36),
  "orange",
  [-1.15, 2.65, -8.65],
  [Math.PI / 2, 0, 0],
);
beam([-1.15, 2.65, -9.06], [-1.15, 2.65, -8.98], 0.07, "metal");

// Recessed exit: thick jambs, lintel, interior side walls and a dark floor.
architectureRole = "ExitStructure";
for (const x of [3.98, 6.02])
  box("exit jamb", 0.33, 3.14, 0.78, x, 1.57, -7.2, "stone", 0.065);
box("exit lintel", 2.4, 0.34, 0.85, 5, 3.03, -7.2, "stone", 0.065);
for (const x of [4.12, 5.88])
  box("inside wall", 0.12, 2.85, 1.95, x, 1.42, -8.13, "darkStone", 0.02);
box("inside ceiling", 1.9, 0.12, 1.95, 5, 2.85, -8.13, "darkStone", 0.02);
box("passage floor", 1.9, 0.08, 2.0, 5, -0.03, -8.08, "darkStone", 0.015);
box("passage darkness", 1.9, 2.88, 0.12, 5, 1.41, -9.05, "darkStone", 0.005);
box("left wall infill", 0.4, 2.8, 1.6, 3.94, 1.4, -8.03, "stone", 0.035);
box("right wall infill", 0.6, 2.8, 1.6, 6.18, 1.4, -8.03, "stone", 0.035);
solid("door-left", 3.98, -7.2, 0.33, 0.78);
solid("door-right", 6.02, -7.2, 0.33, 0.78);
solid("door-left-infill", 3.94, -8.03, 0.4, 1.6);
solid("door-right-infill", 6.18, -8.03, 0.6, 1.6);
architectureRole = "BossEntrance";
// The secondary Boss entrance remains a separate progression-controlled component.
box(
  "boss door",
  1.55,
  2.5,
  0.08,
  0,
  1.25,
  -9.2,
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
    -9.1,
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
  -9.1,
  "stone",
  0.03,
  0,
  "BossEntrance",
);

// Record board frame, pedestal and front face reserved for runtime lettering.
architectureRole = "RecordBoard";
const boardPos = [-8.05, 1.95, -1.0],
  boardYaw = 0.45;
box("record frame", 2.05, 1.13, 0.14, ...boardPos, "stone", 0.075, boardYaw);
cylinder(0.075, 0.095, 1.55, -8.05, 0.775, -1, "metal");
cylinder(0.35, 0.43, 0.16, -8.05, 0.08, -1, "stone");
const face = new T.PlaneGeometry(1.86, 0.94);
add(
  face,
  "screen",
  [-8.05 + Math.sin(boardYaw) * 0.085, 1.95, -1 + Math.cos(boardYaw) * 0.085],
  [0, boardYaw, 0],
  "RecordFace",
);
solid("record-board", -8.05, -1, 0.5, 0.5);
const start = new T.PlaneGeometry(1.9, 0.13);
add(start, "ivory", [-7.1, 0.012, 1.3], [-Math.PI / 2, 0, -0.05]);

// Civil-service workstation with real legs, drawer, hardware and stacked paper.
architectureRole = "Workstation";
for (const x of [7.2, 8.6])
  for (const z of [-2.32, -1.68])
    box("desk leg", 0.12, 1.04, 0.12, x, 0.52, z, "wood", 0.025);
box("desk top", 1.9, 0.16, 1.02, 7.9, 1.12, -2, "wood", 0.045);
for (let i = 0; i < 2; i++) {
  box("drawer", 0.74, 0.23, 0.18, 7.9, 0.88 - i * 0.25, -1.57, "wood", 0.022);
  box(
    "drawer pull",
    0.19,
    0.045,
    0.07,
    7.9,
    0.88 - i * 0.25,
    -1.45,
    "brass",
    0.018,
  );
}
solid("desk", 7.9, -2, 1.9, 1.02);
cylinder(0.14, 0.14, 0.48, 7.35, 1.43, -2.16, "teal");
cylinder(0.145, 0.145, 0.075, 7.35, 1.71, -2.16, "metal");
cylinder(0.12, 0.12, 0.035, 7.35, 1.75, -2.16, "teal");
for (let i = 0; i < 7; i++)
  box(
    "paper sheets",
    0.62,
    0.026,
    0.49,
    7.95 + (i % 2) * 0.022,
    1.225 + i * 0.03,
    -2.1,
    "paper",
    0.006,
    ((i % 3) - 1) * 0.025,
  );
box("stamp base", 0.24, 0.07, 0.23, 8.51, 1.25, -1.93, "metal", 0.025);
cylinder(0.055, 0.09, 0.15, 8.51, 1.36, -1.93, "red");
add(new T.SphereGeometry(0.085, 16, 10), "red", [8.51, 1.44, -1.93]);
tube(
  [
    [7.48, 1.22, -1.55],
    [7.4, 1.1, -1.43],
    [7.43, 0.75, -1.4],
    [7.52, 0.65, -1.4],
  ],
  0.025,
  "teal",
);
box("badge backing", 0.31, 0.4, 0.025, 7.5, 0.59, -1.38, "ivory", 0.02);
add(new T.PlaneGeometry(0.265, 0.35), "badge", [7.5, 0.59, -1.36]);

architectureRole = "PullUpBar";
for (const z of [2.0, 3.4]) {
  cylinder(0.065, 0.085, 2.6, 8.25, 1.3, z, "metal");
  box("bar base", 0.65, 0.13, 0.48, 8.25, 0.065, z, "metal", 0.045);
  for (const dx of [-0.22, 0.22])
    cylinder(0.025, 0.025, 0.035, 8.25 + dx, 0.15, z, "brass");
  solid("bar", 8.25, z, 0.65, 0.48);
}
beam([8.25, 2.6, 2], [8.25, 2.6, 3.4], 0.08, "metal");
architectureRole = "Cones";
for (const [x, z] of [
  [6.15, -0.55],
  [7.15, -0.55],
  [6.15, 0.55],
  [7.15, 0.55],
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
  add(
    g,
    "foliage",
    [x, y, z],
    [0, 0, 0],
    "Plants",
    0.75 + random() * 0.35,
  );
}
// Small greenery from the approved concept, restricted to the wall edge.
architectureRole = "Plants";
cylinder(0.22, 0.3, 0.42, -8.18, 0.21, 2.25, "stone");
solid("plant-pot", -8.18, 2.25, 0.6, 0.6);
for (let i = 0; i < 8; i++) {
  const a = (i / 8) * Math.PI * 2;
  beam(
    [-8.18, 0.37, 2.25],
    [
      -8.18 + Math.sin(a) * 0.2,
      0.85 + random() * 0.25,
      2.25 + Math.cos(a) * 0.2,
    ],
    0.013,
    "foliage",
  );
  leaf(
    -8.18 + Math.sin(a) * 0.24,
    0.88 + random() * 0.25,
    2.25 + Math.cos(a) * 0.24,
    0.2,
    a,
  );
}
const vine = [];
for (let i = 0; i < 13; i++) {
  const y = 3.75 - i * 0.15,
    x = 6.45 + Math.sin(i * 0.8) * 0.12,
    z = -6.75;
  vine.push([x, y, z]);
  if (i % 2 === 0) {
    leaf(x + 0.1, y, z + 0.07, 0.15, 0.6);
    leaf(x - 0.1, y - 0.1, z + 0.07, 0.13, -0.8);
  }
}
tube(vine, 0.018, "foliage");
for (let i = 0; i < 22; i++) {
  const a = random() * Math.PI * 2,
    r = 8.5 + random() * 0.5;
  if (Math.sin(a) > 0.8) continue;
  for (let j = 0; j < 3; j++)
    leaf(
      Math.cos(a) * r + (random() - 0.5) * 0.15,
      0.025,
      Math.sin(a) * r + (random() - 0.5) * 0.15,
      0.055 + random() * 0.035,
      random() * Math.PI,
    );
}

// Finished practical fixtures. Their illumination is attached from this same design data at runtime.
architectureRole = "StallLighting";
box("concealed strip housing", 3.0, 0.09, 0.16, -6, 3.37, -5.02, "wood", 0.018);
box("strip diffuser", 2.8, 0.035, 0.13, -6, 3.315, -5.02, "warmGlass", 0.008);

architectureRole = "WallLight";
box("sconce wall plate", 0.23, 0.48, 0.08, -2.7, 3.48, -6.91, "brass", 0.07);
tube([[-2.7, 3.62, -6.88], [-2.7, 3.79, -6.65], [-2.7, 3.61, -6.48]], 0.037, "brass");
cylinder(0.15, 0.15, 0.36, -2.7, 3.35, -6.48, "warmGlass");
cylinder(0.17, 0.17, 0.065, -2.7, 3.565, -6.48, "brass");
cylinder(0.17, 0.12, 0.065, -2.7, 3.135, -6.48, "brass");

architectureRole = "DeskLighting";
cylinder(0.14, 0.16, 0.045, 8.55, 1.225, -2.32, "lampShade");
tube([[8.55, 1.25, -2.32], [8.55, 1.72, -2.32], [8.39, 1.91, -2.26], [8.18, 1.87, -2.16]], 0.025, "brass");
cylinder(0.08, 0.21, 0.22, 8.18, 1.78, -2.16, "lampShade");
cylinder(0.18, 0.18, 0.018, 8.18, 1.662, -2.16, "warmGlass");

// Cut the rounded masonry at the actual rectangular opening, retaining UV/color data.
// Jambs and tunnel walls cap these cuts as separate finished meshes.
function clearDoorOpening(geometry) {
  const keys = ["position", "normal", "uv", "color"],
    sizes = [3, 3, 2, 3],
    data = keys.map(() => []),
    p = geometry.attributes.position;
  const left = modelPoint("ExitStructure", 4.14, 0, -6.8),
    right = modelPoint("ExitStructure", 5.86, 2.88, -10);
  const planes = [
    [0, left[0], true],
    [0, right[0], false],
    [1, 0.025, true],
    [1, right[1], false],
    [2, right[2], true],
    [2, left[2], false],
  ];
  function clipped(poly, axis, bound, greater) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i],
        b = poly[(i + 1) % poly.length],
        da = (a[axis] - bound) * (greater ? 1 : -1),
        db = (b[axis] - bound) * (greater ? 1 : -1);
      if (da >= -1e-8) out.push(a);
      if (da < 0 !== db < 0) {
        const t = da / (da - db);
        out.push(a.map((v, j) => v + (b[j] - v) * t));
      }
    }
    return out;
  }
  function emit(poly) {
    for (let i = 1; i < poly.length - 1; i++)
      for (const v of [poly[0], poly[i], poly[i + 1]]) {
        let offset = 0;
        for (let k = 0; k < keys.length; k++) {
          data[k].push(...v.slice(offset, offset + sizes[k]));
          offset += sizes[k];
        }
      }
  }
  for (let i = 0; i < p.count; i += 3) {
    const tri = [];
    for (let j = 0; j < 3; j++) {
      const vertex = [];
      for (const key of keys) {
        const a = geometry.attributes[key];
        for (let k = 0; k < a.itemSize; k++)
          vertex.push(a.array[(i + j) * a.itemSize + k]);
      }
      tri.push(vertex);
    }
    const outside = planes.some(([axis, bound, greater]) =>
      tri.every((v) => (greater ? v[axis] < bound : v[axis] > bound)),
    );
    if (outside) {
      emit(tri);
      continue;
    }
    let inside = tri;
    for (const [axis, bound, greater] of planes) {
      const outsidePoly = clipped(inside, axis, bound, !greater);
      if (outsidePoly.length >= 3) emit(outsidePoly);
      inside = clipped(inside, axis, bound, greater);
      if (inside.length < 3) break;
    }
  }
  const result = new T.BufferGeometry();
  keys.forEach((key, i) =>
    result.setAttribute(key, new T.Float32BufferAttribute(data[i], sizes[i])),
  );
  result.normalizeNormals();
  geometry.dispose();
  return result;
}
const scene = new T.Scene();
scene.name = "CH1_Room_V4";
const roles = new Map();
for (const [id, list] of buckets) {
  const [role, key] = id.split("__");
  if (!roles.has(role)) {
    const group = new T.Group();
    group.name = role;
    roles.set(role, group);
    scene.add(group);
  }
  let geo = mergeGeometries(list, false);
  if (role === "Architecture" && key === "stone") geo = clearDoorOpening(geo);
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
// Package original generated PNG bytes into the GLB; no image resampling or repainting.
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
const glb = path.join(source, "ch1-room-v4.glb");
await writeFile(glb, Buffer.from(binary));
await copyFile(glb, path.join(runtime, "ch1-room-v4.glb"));
const manifest = {
  version: 4,
  reference: "art/reference/第一章房间_灯光与比例_V2.png",
  model: "ch1-room-v4.glb",
  embeddedTextures: doc.images.length,
  radius: ROOM_RADIUS,
  residentHeight: RESIDENT_HEIGHT,
  playerScale: PLAYER_SCALE,
  practicalLights: PRACTICALS,
  portal: {
    position: modelPoint("ExitStructure", 5, 1.4, -8.9),
    width: 1.65 * frameFor("ExitStructure").scale[0],
    height: 2.72 * frameFor("ExitStructure").scale[1],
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
  workstation: { x: 5.9, z: -2 },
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
