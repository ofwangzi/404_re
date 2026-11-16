import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import manifest from "./modelManifest.json";
import { DOOR } from "./layout.js";
import { modelPoint, frameFor } from "./design.js";
import { createPracticalLighting } from "./lighting.js";

const BASE = `${import.meta.env.BASE_URL}ch1/`;
export function buildWorld(scene, initial) {
  const group = new THREE.Group();
  group.name = "chapter-one-room-v5";
  scene.add(group);
  const practicals = createPracticalLighting(group, manifest.practicalLights);
  const textureLoader = new THREE.TextureLoader(),
    textures = new Map(),
    loads = [],
    materialPaths = new Set();
  let state = initial,
    modelLoaded = false,
    loadError = null,
    disposed = false,
    recordVersion = 0;
  const embeddedMaps = new Set();
  const tex = (file, { repeat = 1, srgb = true } = {}) => {
    if (textures.has(file)) return textures.get(file);
    let resolve, reject;
    const done = new Promise((a, b) => {
      resolve = a;
      reject = b;
    });
    loads.push(done);
    const t = textureLoader.load(
      BASE + "tex/" + file,
      () => resolve(),
      undefined,
      (e) => reject(new Error("Texture unavailable: " + file)),
    );
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 8;
    t.userData.path = file;
    textures.set(file, t);
    materialPaths.add(file);
    return t;
  };
  const obstacles = manifest.colliders.map((b) => ({
    ...b,
    mesh: { position: new THREE.Vector3(b.x, 0, b.z) },
  }));
  const cloth = new THREE.Group();
  cloth.name = "cloth-visibility";
  group.add(cloth);
  const stock = new THREE.Group();
  group.add(stock);
  const boss = new THREE.Group();
  group.add(boss);
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(0.3, 24, 18),
    new THREE.MeshStandardMaterial({
      map: tex("hoop/basketball_color_albedo.png"),
      roughness: 0.76,
    }),
  );
  ball.castShadow = true;
  group.add(ball);
  const doorMaterial = new THREE.MeshStandardMaterial({
    map: tex("door/door_lit_color_albedo.png"),
    emissiveMap: tex("door/door_lit_color_emissive.png"),
    emissive: "#93e6ed",
    emissiveIntensity: 0.6,
    roughness: 0.7,
  });
  const door = new THREE.Mesh(
    new THREE.PlaneGeometry(manifest.portal.width, manifest.portal.height),
    doorMaterial,
  );
  door.position.fromArray(manifest.portal.position);
  group.add(door);
  const glow = new THREE.PointLight("#9cf2ff", 0, 5);
  glow.position.set(DOOR.x, 1.7, DOOR.z + 0.7);
  group.add(glow);
  let board = null,
    signMap = null;
  const recordCanvas = document.createElement("canvas");
  recordCanvas.width = 1024;
  recordCanvas.height = 512;
  const recordMap = new THREE.CanvasTexture(recordCanvas);
  recordMap.colorSpace = THREE.SRGBColorSpace;
  async function updateRecord(s) {
    if (!board) return;
    const version = ++recordVersion;
    if (!s.npcOpen.zwhy) {
      board.material.map = tex("zwhy/record_board_dash_color_albedo.png");
      board.material.needsUpdate = true;
      return;
    }
    const load = (file) =>
      new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = BASE + "tex/" + file;
      });
    try {
      const [background, atlas] = await Promise.all([
        load("zwhy/record_board_blank_color_albedo.png"),
        load("zwhy/digit_atlas_color.png"),
      ]);
      if (disposed || version !== recordVersion) return;
      const ctx = recordCanvas.getContext("2d");
      ctx.clearRect(0, 0, 1024, 512);
      ctx.drawImage(background, 0, 0);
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
      board.material.needsUpdate = true;
    } catch (e) {
      console.warn("纪录牌加载失败", e);
    }
  }
  function apply(s) {
    state = s;
    cloth.visible = !s.npcOpen.zhang;
    stock.visible = s.npcOpen.zhang;
    boss.visible = s.clearedStages.includes("1-3");
    door.visible = s.doorState === "ch2";
    glow.intensity = door.visible ? 2 : 0;
    updateRecord(s);
  }
  const ready = new GLTFLoader()
    .loadAsync(BASE + "models/" + manifest.model)
    .then(async (gltf) => {
      if (disposed) return false;
      const root = gltf.scene;
      root.name = "modeled-environment-v5";
      group.add(root);
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        const key = o.material.name,
          def = manifest.materials[key];
        if (key === "warmGlass") o.castShadow = false;
        if (def) {
          o.material.roughness = def.roughness;
          o.material.metalness = def.metalness || 0;
          if (def.doubleSide) o.material.side = THREE.DoubleSide;
          if (def.texture) {
            if (o.material.map) {
              o.material.map.anisotropy = 8;
              o.material.map.userData.path = def.texture;
              materialPaths.add(def.texture);
              embeddedMaps.add(o.material.map);
            } else o.material.map = tex(def.texture);
          }
          o.material.needsUpdate = true;
        }
      });
      for (const [role, target] of [
        ["StallCover", cloth],
        ["StallStock", stock],
        ["BossEntrance", boss],
      ]) {
        const node = root.getObjectByName(role);
        if (node) target.add(node);
      }
      const record = root.getObjectByName("RecordFace");
      board = record?.children.find((o) => o.isMesh);
      if (!board) throw new Error("Missing record-board mesh in room model");
      const sign = root
        .getObjectByName("StallSign")
        ?.children.find((o) => o.isMesh);
      if (sign) {
        // The exported sign plane shares the record board's material and UV
        // pipeline; a runtime plane keeps the shop lettering independent.
        sign.visible = false;
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 128;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#e9d9ba";
        ctx.fillRect(0, 0, 512, 128);
        ctx.fillStyle = "#6b4a2f";
        ctx.font = "bold 72px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("NEIL SHOP", 256, 70);
        signMap = new THREE.CanvasTexture(canvas);
        signMap.colorSpace = THREE.SRGBColorSpace;
        const [sx, , sz] = modelPoint("Stall", 0, 0, 0.72);
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(1.4, 0.34),
          new THREE.MeshStandardMaterial({ map: signMap, roughness: 0.86 }),
        );
        plane.position.set(sx, 0.78, sz);
        plane.rotation.y = frameFor("Stall").yaw;
        group.add(plane);
      }
      apply(state);
      await Promise.all(loads);
      modelLoaded = true;
      return true;
    })
    .catch((e) => {
      loadError = String(e);
      console.error("房间模型加载失败", e);
      return false;
    });
  apply(state);
  return {
    group,
    obstacles,
    ball,
    cloth,
    ready,
    workstation: manifest.workstation,
    apply,
    appearance() {
      return {
        finish: "textured",
        modelVersion: manifest.version,
        modelLoaded,
        error: loadError,
        model: manifest.model,
        embeddedTextureCount: embeddedMaps.size,
        floorTiles: manifest.floorTiles,
        wallBlocks: manifest.wallBlocks,
        triangles: manifest.triangles,
        radius: manifest.radius,
        residentHeight: manifest.residentHeight,
        practicalLights: practicals.snapshot(),
        exitLightIntensity: glow.intensity,
        materialPaths: [...materialPaths],
        recordTexture:
          board?.material.map?.userData.path || "digit-atlas-color",
      };
    },
    dispose() {
      disposed = true;
      practicals.dispose();
      group.removeFromParent();
      textures.forEach((t) => t.dispose());
      embeddedMaps.forEach((t) => t.dispose());
      recordMap.dispose();
      signMap?.dispose();
      group.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) for (const m of [].concat(o.material)) m.dispose();
      });
    },
  };
}
