import * as THREE from "three";
import { DOOR } from "./layout.js";
const BASE = `${import.meta.env.BASE_URL}ch1/tex/`;
export function buildWorld(scene, state) {
  const group = new THREE.Group();
  group.name = "chapter-one-room";
  scene.add(group);
  const loader = new THREE.TextureLoader(),
    textures = new Map(),
    bindings = [],
    obstacles = [];
  const texture = (file, repeat = 1) => {
    const key = `${file}:${repeat}`;
    if (!textures.has(key)) {
      const t = loader.load(BASE + file);
      t.colorSpace = /normal|roughness/.test(file)
        ? THREE.NoColorSpace
        : THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      t.userData.path = file;
      textures.set(key, t);
    }
    return textures.get(key);
  };
  function material(
    zone,
    file,
    { repeat = 1, transparent = false, greyOnly = false, ...opts } = {},
  ) {
    const m = new THREE.MeshStandardMaterial({
      map: texture(file.replace("{s}", "color"), repeat),
      roughness: 0.88,
      transparent,
      ...opts,
    });
    bindings.push({ m, zone, file, repeat, greyOnly });
    return m;
  }
  const stone = (zone) => material(zone, "wall/wall_stone_{s}_albedo.png");
  function box(w, h, d, x, y, z, m, solid = true) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    if (solid) obstacles.push({ x, z, w, d, mesh });
    return mesh;
  }
  function plane(w, h, x, y, z, m, rotation = 0) {
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    o.position.set(x, y, z);
    o.rotation.y = rotation;
    group.add(o);
    return o;
  }
  function cylinder(rt, rb, h, x, y, z, m, solid = false) {
    const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 16), m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    group.add(o);
    if (solid) obstacles.push({ x, z, w: rb * 2, d: rb * 2, mesh: o });
    return o;
  }
  // Keep the authored floor sectors, with finished textures in every sector.
  // CircleGeometry starts at +X and becomes -Z after rotation onto the ground.
  const sectors = [
    ["kezi", -0.35, 0.8],
    ["room", 0.45, 0.38],
    ["niel3", 0.83, 0.36],
    ["niel1", 1.19, 0.38],
    ["niel2", 1.57, 0.36],
    ["zhang", 1.93, 0.65],
    ["zwhy", 2.58, 0.9],
    ["room", 3.48, 2 * Math.PI - 0.35 - 3.48],
  ];
  for (const [zone, start, length] of sectors) {
    const geo = new THREE.CircleGeometry(9.8, 36, start, length);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3);
    const mesh = new THREE.Mesh(
      geo,
      material(zone, "floor/floor_flagstone_{s}_albedo.png"),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  cylinder(10, 10, 0.65, 0, -0.34, 0, stone("room"));
  for (let i = 0; i < 40; i++) {
    const a = ((i + 0.5) / 40) * Math.PI * 2,
      x = Math.cos(a) * 9.6,
      z = Math.sin(a) * 9.6;
    const zone =
      z < -7
        ? x < -3
          ? "zhang"
          : "niel"
        : x < -5
          ? "zwhy"
          : x > 5
            ? "kezi"
            : "room";
    const back = z < -0.4,
      h = back ? 3.8 : 0.42;
    const wall = box(1.57, h, 0.45, x, h / 2, z, stone(zone), false);
    wall.rotation.y = -a - Math.PI / 2;
    const cap = box(1.6, 0.18, 0.62, x, h + 0.08, z, stone(zone), false);
    cap.rotation.y = wall.rotation.y;
    if (!back && i % 2 === 0) {
      const rail = box(1.6, 0.12, 0.12, x, 0.95, z, stone("room"), false);
      rail.rotation.y = wall.rotation.y;
      box(0.12, 0.8, 0.12, x, 0.4, z, stone("room"), false);
    }
  }
  // The counter is behind the route to Zhang; his stool is outside its right edge.
  const wood = material("zhang", "stall/stall_wood_{s}_albedo.png");
  box(2.6, 1.05, 0.85, -6, 0.525, -5.45, wood);
  for (const x of [-7.25, -4.75]) box(0.12, 2.8, 0.12, x, 1.4, -6.3, wood);
  box(
    2.9,
    0.18,
    1.8,
    -6,
    2.85,
    -5.9,
    material("zhang", "stall/awning_stripe_{s}_albedo.png"),
    false,
  );
  const cloth = box(
    2.68,
    1.1,
    0.94,
    -6,
    0.58,
    -5.45,
    material("zhang", "stall/cover_cloth_grey_albedo.png", { greyOnly: true }),
    false,
  );
  box(0.58, 0.48, 0.58, -4.15, 0.24, -5.6, wood);
  const crates = [];
  for (let i = 0; i < 3; i++)
    crates.push(
      box(
        0.54,
        0.38,
        0.48,
        -6.8 + i * 0.8,
        1.25,
        -5.45,
        material("zhang", `stall/crate_${"abc"[i]}_{s}_albedo.png`),
        false,
      ),
    );
  plane(
    0.75,
    0.7,
    -7.35,
    1.1,
    -4.92,
    material("zhang", "stall/price_board_blank_{s}_albedo.png"),
  );
  // Hoop is on the rear wall, left of Niel, and does not block the approach.
  plane(
    2.1,
    1.3,
    -1.15,
    3.0,
    -9.12,
    material("niel", "hoop/backboard_{s}_albedo.png"),
  );
  const rimMat = new THREE.MeshStandardMaterial({
    color: "#e26f2a",
    roughness: 0.65,
  });
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.045, 8, 24),
    rimMat,
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.set(-1.15, 2.65, -8.65);
  group.add(rim);
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 20, 14),
    material("niel", "hoop/basketball_{s}_albedo.png"),
  );
  ball.castShadow = true;
  group.add(ball);
  // Background Boss entrance is distinct from the empty chapter door.
  const boss = plane(
    1.5,
    2.5,
    0,
    1.25,
    -9.18,
    material("niel", "door/door_empty_grey_albedo.png", { greyOnly: true }),
  );
  const bossFrame = [
    box(0.18, 2.6, 0.28, -0.84, 1.3, -9.05, stone("niel"), false),
    box(0.18, 2.6, 0.28, 0.84, 1.3, -9.05, stone("niel"), false),
    box(1.86, 0.18, 0.28, 0, 2.6, -9.05, stone("niel"), false),
  ];
  const doorMat = material("room", "door/door_empty_grey_albedo.png", {
    greyOnly: true,
  });
  const door = plane(1.65, 2.75, DOOR.x, 1.4, DOOR.z, doorMat);
  for (const x of [DOOR.x - 0.97, DOOR.x + 0.97])
    box(0.28, 3.1, 0.35, x, 1.55, DOOR.z, stone("room"));
  box(2.22, 0.28, 0.35, DOOR.x, 3.05, DOOR.z, stone("room"));
  const glow = new THREE.PointLight("#9cf2ff", 0, 5);
  glow.position.set(DOOR.x, 1.7, DOOR.z + 0.7);
  group.add(glow);
  // Race marker and record board, outside the central paths.
  const line = plane(
    2,
    0.25,
    -7.15,
    0.015,
    1.1,
    material("zwhy", "zwhy/start_line_{s}_decal.png", { transparent: true }),
  );
  line.rotation.x = -Math.PI / 2;
  box(0.18, 1.65, 0.18, -8.1, 0.825, -1.0, stone("zwhy"));
  const board = plane(
    2,
    1,
    -8.05,
    2,
    -1,
    material("zwhy", "zwhy/record_board_dash_{s}_albedo.png"),
  );
  board.rotation.y = 0.45;
  // Workstation is on the right wall, away from the back door and its approach.
  const desk = material("kezi", "kezi/desk_wood_{s}_albedo.png");
  box(0.75, 1.1, 1.9, 8.6, 0.55, 0.1, desk);
  cylinder(
    0.12,
    0.14,
    0.5,
    8.5,
    1.35,
    -0.5,
    material("kezi", "kezi/thermos_{s}_albedo.png"),
  );
  box(
    0.48,
    0.18,
    0.5,
    8.5,
    1.2,
    0.15,
    material("kezi", "kezi/file_stack_top_{s}_albedo.png"),
    false,
  );
  cylinder(
    0.08,
    0.1,
    0.2,
    8.5,
    1.2,
    0.7,
    material("kezi", "kezi/stamp_{s}_albedo.png"),
  );
  plane(
    0.25,
    0.34,
    8.21,
    0.7,
    0.1,
    material("kezi", "kezi/badge_{s}_albedo.png"),
    -Math.PI / 2,
  );
  plane(
    0.1,
    0.55,
    8.2,
    1.05,
    0.1,
    material("kezi", "kezi/lanyard_{s}_albedo.png"),
    -Math.PI / 2,
  );
  const metal = material("kezi", "kezi/pullup_bar_metal_{s}_albedo.png");
  for (const z of [2.0, 3.4]) {
    cylinder(0.07, 0.07, 2.7, 8.25, 1.35, z, metal, true);
    box(0.65, 0.12, 0.4, 8.25, 0.06, z, metal);
  }
  box(0.12, 0.12, 1.55, 8.25, 2.7, 2.7, metal, false);
  for (const [x, z] of [
    [6.15, -0.55],
    [7.15, -0.55],
    [6.15, 0.55],
    [7.15, 0.55],
  ]) {
    cylinder(
      0.035,
      0.16,
      0.42,
      x,
      0.21,
      z,
      material("kezi", "kezi/cone_{s}_albedo.png"),
      true,
    );
    box(0.35, 0.08, 0.35, x, 0.04, z, metal);
  }
  const recordCanvas = document.createElement("canvas");
  recordCanvas.width = 1024;
  recordCanvas.height = 512;
  const recordMap = new THREE.CanvasTexture(recordCanvas);
  recordMap.colorSpace = THREE.SRGBColorSpace;
  let recordVersion = 0;
  async function updateRecord(s) {
    const version = ++recordVersion,
      color = "color";
    if (!s.npcOpen.zwhy) {
      board.material.map = texture(
        `zwhy/record_board_dash_${color}_albedo.png`,
      );
      return;
    }
    const load = (file) =>
      new Promise((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = BASE + file;
      });
    try {
      const [bg, atlas] = await Promise.all([
        load(`zwhy/record_board_blank_${color}_albedo.png`),
        load(`zwhy/digit_atlas_${color}.png`),
      ]);
      if (version !== recordVersion) return;
      const ctx = recordCanvas.getContext("2d");
      ctx.clearRect(0, 0, 1024, 512);
      ctx.drawImage(bg, 0, 0);
      const seconds = Math.floor(s.record),
        text = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
      [...text].forEach((ch, i) => {
        const k = "0123456789:-".indexOf(ch);
        ctx.drawImage(
          atlas,
          (k % 8) * 64,
          Math.floor(k / 8) * 128,
          64,
          128,
          600 + i * 64,
          252,
          64,
          128,
        );
      });
      recordMap.needsUpdate = true;
      board.material.map = recordMap;
    } catch (e) {
      console.warn("纪录牌贴图加载失败", e);
    }
  }
  function apply(s) {
    for (const b of bindings) {
      // 2026-11-11: finished materials are independent from quest progress.
      // The covered counter and unlit doorway retain their actual fabric/dark textures.
      const file = b.file.replace("{s}", "color");
      b.m.map = texture(file, b.repeat);
      if (
        /floor_flagstone|wall_stone|desk_wood|stall_wood|awning_stripe|cover_cloth|crate_[abc]_/.test(
          file,
        )
      ) {
        b.m.normalMap = texture(file.replace("_albedo", "_normal"), b.repeat);
        b.m.normalScale.set(0.3, 0.3);
        b.m.roughnessMap = texture(
          file.replace("_albedo", "_roughness"),
          b.repeat,
        );
      }
    }
    cloth.visible = !s.npcOpen.zhang;
    crates.forEach((c) => (c.visible = s.npcOpen.zhang));
    const lit = s.doorState === "ch2";
    door.material.map = texture(
      `door/door_${lit ? "lit_color" : "empty_grey"}_albedo.png`,
    );
    door.material.emissive.set(lit ? "#9cf2ff" : "#000000");
    door.material.emissiveMap = lit
      ? texture("door/door_lit_color_emissive.png")
      : null;
    door.material.needsUpdate = true;
    glow.intensity = lit ? 3 : 0;
    boss.visible = s.clearedStages.includes("1-3");
    bossFrame.forEach((part) => (part.visible = boss.visible));
    updateRecord(s);
  }
  apply(state);
  return {
    group,
    obstacles,
    ball,
    cloth,
    apply,
    appearance() {
      return {
        finish: "textured",
        materialPaths: bindings
          .map(({ m }) => m.map?.userData.path)
          .filter(Boolean),
        recordTexture: board.material.map?.userData.path || "digit-atlas-color",
      };
    },
    dispose() {
      group.removeFromParent();
      textures.forEach((t) => t.dispose());
      recordMap.dispose();
      group.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) for (const m of [].concat(o.material)) m.dispose();
      });
    },
  };
}
