import { makeGlyphBlob } from "./room/glyphBlob.js";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { buildBlockout, PAL } from "./room/blockout.js";
import { L, DOOR_RANGE } from "./room/layout.js";
import { HERO_FILL, makeHero, HERO_COLORS } from "./room/hero.js";
import { presetAppearance } from "./sys/appearance.js";
import { createResidualAI } from "./room/residualAI.js";
import { toast } from "./ui/dom.js";
import { createHud } from "./ui/hud.js";
import { P03, P04, AI_LINE } from "./data/prologue.js";
import { sfx } from "./core/audio.js";
import { bootRouter } from "./sys/router.js";
import { mountChapterRoom } from "./ch1Room/play.js";
import "./ui/sys.css";
import { tickMaterials } from "./s4/materials.js";
import { setScreenRenderer, setScreenBloomPass } from "./s4/screens.js";

// 初始房间：S1–S3 场景 + 残留 AI + 序章 P-02~P-04 流程（系统界面 / 存档 / 路由见 sys/router.js）
// 调试参数：?orbit=1 自由视角；?cam=ai 残留 AI 特写；?t=秒 冻结着色器时间（截帧序列用）
//          ?flow=0 静态场景（无弹窗，角色和 AI 同时在场）；?state=ai|popup|build|fade|done 直接跳到流程状态
const params = new URLSearchParams(location.search);
if (params.has("err")) {
  window.__texlog = params.get("err") === "2"; // 调试：把报错画到页面上（无头截图里看不到控制台）
  const box = Object.assign(document.createElement("pre"), {
    style:
      "position:fixed;left:0;top:0;right:0;margin:0;color:#f88;font:11px monospace;z-index:999;white-space:pre-wrap;background:#000c;max-height:100vh;overflow:hidden",
  });
  addEventListener("DOMContentLoaded", () => document.body.appendChild(box));
  document.body?.appendChild(box);
  const ce = console.error.bind(console),
    cw = console.warn.bind(console);
  console.error = (...a) => {
    box.textContent += a.join(" ").slice(0, 1500) + "\n";
    ce(...a);
  };
  console.warn = (...a) => {
    box.textContent += "W: " + a.join(" ").slice(0, 400) + "\n";
    cw(...a);
  };
  addEventListener("error", (e) => {
    box.textContent += "E: " + e.message + "\n";
  });
}
const HEMI = 2.0,
  KEY = 1.0;
const BLOOM = { strength: 0.4, radius: 0.45, threshold: 0.0 };
const canvas = document.getElementById("gl");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.localClippingEnabled = true; // 角色生成扫描用

const scene = new THREE.Scene();
scene.background = new THREE.Color(PAL.void);
scene.fog = new THREE.Fog(PAL.void, 42, 75); // 下方按镜头距离平移

// 参考图机位：长焦俯视，模拟等距感
const CAM = { fov: 18, dist: 56, pitch: 0.58, ty: 1.0, tz: -0.5 }; // S3 定稿机位（S2 时为 FOV24 / 39 / 0.66 / 目标 (0,1.6,0.4)）
for (const k of Object.keys(CAM))
  if (params.has(k)) CAM[k] = parseFloat(params.get(k)); // 调试：?dist=..&pitch=..
const camera = new THREE.PerspectiveCamera(CAM.fov, 16 / 9, 0.1, 200);
// 正面俯角约 40°，长焦
const target = new THREE.Vector3(0, CAM.ty, CAM.tz);
camera.position
  .copy(target)
  .add(
    new THREE.Vector3(
      0,
      Math.sin(CAM.pitch),
      Math.cos(CAM.pitch),
    ).multiplyScalar(CAM.dist),
  );
camera.lookAt(target);
scene.fog.near = CAM.dist + 4;
scene.fog.far = CAM.dist + 37; // S2 时 39→42/75，保持同样的相对雾距

// 环境：冷紫半球光压暗整体（stone_mid 天 / bg_deep 地）
const hemi = new THREE.HemisphereLight(PAL.stone_mid, PAL.bg_deep, HEMI);
scene.add(hemi);
// 弱冷紫主光，只为保留体块阴影方向
const key = new THREE.DirectionalLight("#9c8cc8", KEY);
key.position.set(-6, 26, 18);
key.castShadow = true; // 前上方：投短阴影
key.shadow.mapSize.set(4096, 4096);
key.shadow.bias = -0.0008;
key.shadow.radius = 3;
Object.assign(key.shadow.camera, {
  left: -16,
  right: 16,
  top: 16,
  bottom: -16,
  far: 60,
});
scene.add(key);

camera.aspect = 16 / 9;
camera.updateProjectionMatrix();
setScreenRenderer(renderer); // 屏幕玻璃的局部反射环境（只给玻璃用，不改场景光照）
const room = buildBlockout(camera);
scene.add(room);
if (params.has("err"))
  room.traverse((o) => {
    if (o.isMesh) {
      const a = o.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i++)
        if (Number.isNaN(a[i])) {
          let p = o,
            path = [];
          while (p) {
            path.push(p.type + (p.name ? ":" + p.name : ""));
            p = p.parent;
          }
          console.error(
            "NaN geo",
            o.geometry.type,
            a.length,
            path.length,
            JSON.stringify(o.getWorldPosition(new THREE.Vector3())),
          );
          break;
        }
    }
  });

// ───────── 角色（访客）：按外观组件拼装 ─────────
const heroSolid = makeHero(presetAppearance("preset_default_visitor"), {
  glb: params.get("hero") !== "proc",
  fill: params.get("hero_fill") !== "0",
});
heroSolid.group.position.set(L.hero.x, 0, L.hero.z);
scene.add(heroSolid.group); // 正式 glb 身体（?hero=proc = 程序化占位）
// 换外观时的 0.4 秒 404 乱码闪烁
const glitchMat = new THREE.MeshBasicMaterial({
  color: "#A63A74",
  transparent: true,
  opacity: 0.85,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
glitchMat.userData.bloom = true;

// ───────── 残留 AI：替换原墨团占位（layout blob） ─────────
const ai = createResidualAI({
  position: new THREE.Vector3(L.blob.x, 0, L.blob.z),
  height: 1.8,
});
scene.add(ai.group);
ai.setCamera(camera);
if (params.has("cp")) {
  // 调试/验收近景机位：?cp=x,y,z&ct=x,y,z&cf=fov
  const v = (k, d) =>
    new THREE.Vector3(...(params.get(k) || d).split(",").map(Number));
  camera.fov = parseFloat(params.get("cf") || "30");
  camera.position.copy(v("cp"));
  const tt = v("ct", "0,1,0");
  camera.lookAt(tt);
  target.copy(tt);
  scene.fog.near = 40;
  scene.fog.far = 90;
}
if (params.get("cam") === "ai") {
  // 特写机位
  const f = new THREE.Vector3(L.blob.x, 1.8, L.blob.z);
  camera.fov = 30;
  camera.position.copy(f).add(new THREE.Vector3(0.4, 0.55, 4.6));
  camera.lookAt(f.x, f.y - 0.1, f.z);
  target.copy(f);
  scene.fog.near = 30;
  scene.fog.far = 80;
}

// 选择性 Bloom：只让自发光面（material.userData.bloom）发光，石头地面不糊。
// bloomComposer 先把非发光物体刷黑渲一遍取光晕，finalComposer 叠加后走 OutputPass（ACES + sRGB）画到 canvas，
// preserveDrawingBuffer 仍在 renderer 上，截图拿到的就是最终合成结果。
const size = new THREE.Vector2(1024, 576);
const bloomComposer = new EffectComposer(renderer);
bloomComposer.renderToScreen = false;
bloomComposer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  size,
  BLOOM.strength,
  BLOOM.radius,
  BLOOM.threshold,
);
bloomComposer.addPass(bloom);
const mix = new ShaderPass(
  new THREE.ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      bloomTexture: { value: bloom.renderTargetsHorizontal[0].texture },
    }, // 只取光晕本身，不含原图，避免发光面被叠两遍
    vertexShader:
      "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader:
      "uniform sampler2D baseTexture; uniform sampler2D bloomTexture; varying vec2 vUv; void main(){ gl_FragColor = texture2D(baseTexture, vUv) + vec4(1.0) * texture2D(bloomTexture, vUv); }",
  }),
  "baseTexture",
);
mix.needsSwap = true;
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(mix);
composer.addPass(new OutputPass());

const black = new THREE.MeshBasicMaterial({ color: "#000" });
const saved = new Map(),
  hidden = [],
  cutCache = new Map();
const blackCut = (m) => {
  if (!cutCache.has(m))
    cutCache.set(
      m,
      new THREE.MeshBasicMaterial({
        color: "#000",
        map: m.map,
        alphaTest: m.alphaTest,
        side: m.side,
      }),
    );
  return cutCache.get(m);
};
function renderBloom() {
  const bg = scene.background,
    fog = scene.fog;
  scene.background = null;
  scene.fog = null;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) {
      saved.set(o, o.material);
      o.material = o.material.map((m) => (m.userData.bloom ? m : black));
      return;
    } // 多材质（箭头：正面发光、侧面不发光）
    if (o.material.userData.bloom) return;
    if (o.material.transparent && o.visible) {
      hidden.push(o);
      o.visible = false;
      return;
    } // 玻璃/贴花/反射层：不遮挡后面的荧光层
    saved.set(o, o.material);
    o.material = o.material.alphaTest > 0 ? blackCut(o.material) : black; // 镂空布条：保留镂空
  });
  setScreenBloomPass(true);
  portal.inner.uniforms.uBloomK.value = 1;
  bloomComposer.render();
  setScreenBloomPass(false);
  portal.inner.uniforms.uBloomK.value = 0;
  saved.forEach((m, o) => {
    o.material = m;
  });
  saved.clear();
  hidden.forEach((o) => {
    o.visible = true;
  });
  hidden.length = 0;
  scene.background = bg;
  scene.fog = fog;
}

let controls = null;
if (params.get("orbit")) {
  controls = new OrbitControls(camera, canvas);
  controls.target.copy(target);
}

function resize() {
  const w = innerWidth,
    h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloomComposer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  ai.setViewHeight(h);
}
addEventListener("resize", resize);
resize();
// ───────── 序章流程（P-02 ~ P-04，执行版 V1.1）─────────
// wait（主界面背景）→ p02（全黑，AI 靠近、绕一圈、停住，飘一条“……有人？”）→ confirm（身份确认小窗，P-03）
// → lit（圆环 / 吊灯亮起，房间第一次完整可见）→ play（可操控；AI 留下）→ 门开（P-04）→ AI 带路到门边、门前 6 句自动对白
// → [E] 推门 → enter（AI 先飘进门，玩家跟进，过曝）→ router 显示「进入下一幕」占位。
// 开关：?ai_guide=0 旧流程（确认后 AI 淡出消失、门开）；?ai_line=0 关掉“……有人？”；?door_wait=0 确认后立刻开门；
//       ?visits=1 预览 SUCCESSFUL VISITS（本版不做，待定）；?morph=0 关掉乱码团（旧：落地即成形）。默认（用户 11/3 定）：坠落和 P-02 是乱码团，确认后 1.3 秒拼成造型再点亮房间。
const clock = new THREE.Clock();
const tFreeze = params.has("t") ? parseFloat(params.get("t")) : null;
const portal = room.userData.portal,
  holoMat = room.userData.holoMat,
  holoBase = room.userData.holoBase;
const Q = (k, d) => (params.has(k) ? params.get(k) : d);
const OPT = {
  guide: Q("ai_guide", "1") !== "0",
  aiLine: Q("ai_line", "1") !== "0",
  visits: Q("visits", "0") === "1",
  morph: Q("morph", "1") !== "0",
  doorWait: Q("door_wait", "1") !== "0",
  fall3d: Q("fall3d", "1") !== "0",
};
const hooks = {}; // router 注入：checkpoint(cp) identity(onConfirm) jump(n) door() visits()
const hud = createHud(camera);
addEventListener("resize", () => hud.resize());
const hero = heroSolid,
  hp = hero.group.position;
let state = "wait",
  stateT = 0,
  portalOpen = 0,
  paused = false,
  vnow = 0,
  last = 0,
  visible = true,
  bloomK = 1;
let dbgFrames = 0,
  heroSpeed = 0,
  jumpStart = false; // glb 动画状态
let ctl = false,
  ctlT = 0,
  jumpY = 0,
  vy = 0,
  jumps = 0,
  walkPh = 0,
  camYaw = 0,
  doorPhase = "closed",
  dialogDone = false,
  glitchUntil = -1;
const said = new Set();
const dbg = params.has("dbg")
  ? Object.assign(document.body.appendChild(document.createElement("pre")), {
      style:
        "position:fixed;left:8px;bottom:8px;margin:0;color:#7affd0;font:12px monospace;z-index:99;background:#0008;padding:4px",
    })
  : null;
const setState = (s) => {
  state = s;
  stateT = vnow;
  console.log("[flow]", s);
  if (dbg)
    dbg.dataset.log = (dbg.dataset.log || "") + `${s}@${stateT.toFixed(2)} `;
};

// 灯光：P-02 全黑（只有出生圆环附近被 AI 照亮），确认后 1.2 秒亮到定稿值（lightK=1 即 S1–S4 定稿效果）
const roomLights = [];
room.traverse((o) => {
  if (o.isLight && o !== portal.light && o !== portal.rect)
    roomLights.push([o, o.intensity]);
});
let lightK = 1,
  lightAnim = null;
function applyLight(k) {
  lightK = k;
  hemi.intensity = HEMI * (0.05 + 0.95 * k);
  key.intensity = KEY * k;
  for (const [l, b] of roomLights) l.intensity = b * k;
  holoMat.color.copy(holoBase).multiplyScalar(0.3 + 0.7 * k);
}
const lightTo = (k, dur) => {
  lightAnim = { from: lightK, to: k, t0: vnow, dur };
};

// ───── 角色操控（P-03 起）：WASD / 方向键移动，Space 跳，鼠标拖动转视角；平台边缘和物件是边界 ─────
const OBST = [
  [L.monitorWall, 2.1],
  [L.boxesPrinter, 1.5],
  [L.lampA, 0.55],
  [L.lampB, 0.5],
  [L.shelf, 1.4],
  [L.terminal, 1.2],
  [L.notes, 0.55],
  [L.arrowSign, 0.5],
  [L.portal, 1.1],
  [L.codeCube, 0.85],
  [L.brokenCard, 0.85],
  [L.cone, 0.45],
  [L.warnSign, 0.55],
].map(([p, r]) => ({ x: p.x, z: p.z, r }));
const BOUND_R = Q("coll", "obb") === "circle" ? 8.4 : 9.3,
  HERO_R = 0.35; // 验收 #13：原 8.4 离石沿还有 1.6m（空气墙），放到 9.3（角色外沿 9.65，石沿内侧约 9.7）
const keys = new Set();
addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  keys.add(e.code);
  if (e.code === "Space" && ctl && !paused) {
    e.preventDefault();
    if (jumpY === 0 && vy === 0) doJump();
  }
  if (e.code === "KeyE" && !paused) tryDoor();
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
const camBase = camera.position.clone().sub(target);
const camFree =
  !params.has("cp") && params.get("cam") !== "ai" && !params.get("orbit");
let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  if (ctl && camFree) drag = { x: e.clientX, y0: camYaw, moved: 0 };
});
addEventListener("pointerup", () => {
  drag = null;
});
addEventListener("pointermove", (e) => {
  if (!drag || paused) return;
  drag.moved += Math.abs(e.movementX);
  const sens = hooks.sensitivity?.() ?? 1;
  camYaw = THREE.MathUtils.clamp(
    drag.y0 - (e.clientX - drag.x) * 0.004 * sens,
    -0.75,
    0.75,
  );
});
if (params.has("hero_fill") && params.get("hero_fill") !== "0")
  HERO_FILL.k.value = parseFloat(params.get("hero_fill"));
const _fd = new THREE.Vector3();
function fillDir() {
  _fd.set(0, 0.55, 1).normalize().applyQuaternion(camera.quaternion);
  _fd.y += 0.18;
  _fd.normalize().transformDirection(camera.matrixWorldInverse);
  HERO_FILL.dir.value.copy(_fd);
} // 镜头方向的前上方 → 视空间
let camHold = false; // 3D 坠落镜头接管期间不走自由视角
function applyCam() {
  if (!camFree || camHold) return;
  camera.position
    .copy(target)
    .add(camBase.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), camYaw));
  camera.lookAt(target);
}
// 碰撞（验收 #13 实测后改）：每个物件按真实网格算脚下的有向包围盒（离地 0.15–2.0m 的顶点，按物件朝向），圆形只作 ?coll=circle 旧方案
const PROP_KEYS = [
  "monitorWall",
  "boxesPrinter",
  "lampA",
  "lampB",
  "shelf",
  "terminal",
  "notes",
  "arrowSign",
  "portal",
  "codeCube",
  "brokenCard",
  "cone",
  "warnSign",
];
const OBB = (() => {
  room.updateMatrixWorld(true);
  const v = new THREE.Vector3(),
    out = [];
  for (const k of PROP_KEYS) {
    const p = L[k],
      groups = room.children.filter(
        (c) =>
          Math.hypot(c.position.x - p.x, c.position.z - p.z) < 0.35 &&
          (c.isGroup || c.isMesh),
      );
    if (!groups.length) continue;
    const rot = groups[0].rotation.y,
      c = Math.cos(rot),
      s = Math.sin(rot);
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (const g of groups)
      g.traverse((o) => {
        if (!o.isMesh || !o.geometry?.attributes.position) return;
        const a = o.geometry.attributes.position,
          step = Math.max(1, (a.count / 400) | 0);
        for (let i = 0; i < a.count; i += step) {
          v.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld);
          if (v.y < 0.15 || v.y > 2.0) continue;
          const dx = v.x - p.x,
            dz = v.z - p.z,
            lx = dx * c - dz * s,
            lz = dx * s + dz * c;
          x0 = Math.min(x0, lx);
          x1 = Math.max(x1, lx);
          z0 = Math.min(z0, lz);
          z1 = Math.max(z1, lz);
        }
      });
    if (x0 < x1) out.push({ k, x: p.x, z: p.z, c, s, x0, x1, z0, z1 });
    else {
      const b = new THREE.Box3();
      groups.forEach((g) => b.expandByObject(g));
      if (!b.isEmpty())
        out.push({
          k,
          x: p.x,
          z: p.z,
          c: 1,
          s: 0,
          x0: b.min.x - p.x,
          x1: b.max.x - p.x,
          z0: b.min.z - p.z,
          z1: b.max.z - p.z,
        });
      else console.warn("[coll] 找不到物件网格", k);
    }
  }
  room.traverse((o) => {
    if (o.userData.coll !== "fallenStone") return;
    const b = new THREE.Box3().setFromObject(o);
    out.push({
      k: "fallenStone",
      x: (b.min.x + b.max.x) / 2,
      z: (b.min.z + b.max.z) / 2,
      c: 1,
      s: 0,
      x0: -(b.max.x - b.min.x) / 2,
      x1: (b.max.x - b.min.x) / 2,
      z0: -(b.max.z - b.min.z) / 2,
      z1: (b.max.z - b.min.z) / 2,
    });
  });
  return out;
})();
const COLL_CIRCLE = params.get("coll") === "circle";
function collide(x, z) {
  if (!COLL_CIRCLE) {
    for (let it = 0; it < 2; it++)
      for (const o of OBB) {
        const dx = x - o.x,
          dz = z - o.z,
          lx = dx * o.c - dz * o.s,
          lz = dx * o.s + dz * o.c; // 世界 → 物件局部
        const qx = THREE.MathUtils.clamp(lx, o.x0, o.x1),
          qz = THREE.MathUtils.clamp(lz, o.z0, o.z1);
        let ex = lx - qx,
          ez = lz - qz,
          d = Math.hypot(ex, ez),
          nx,
          nz;
        if (d >= HERO_R) continue;
        if (d < 1e-5) {
          const m = [lx - o.x0, o.x1 - lx, lz - o.z0, o.z1 - lz],
            i = m.indexOf(Math.min(...m));
          nx = [-1, 1, 0, 0][i];
          nz = [0, 0, -1, 1][i];
          const px = i < 2 ? (i ? o.x1 : o.x0) : lx,
            pz = i >= 2 ? (i === 3 ? o.z1 : o.z0) : lz;
          ex = px - lx;
          ez = pz - lz;
          const nlx = px + nx * HERO_R,
            nlz = pz + nz * HERO_R;
          x = o.x + nlx * o.c + nlz * o.s;
          z = o.z - nlx * o.s + nlz * o.c;
          continue;
        }
        const nlx = qx + (ex / d) * HERO_R,
          nlz = qz + (ez / d) * HERO_R;
        x = o.x + nlx * o.c + nlz * o.s;
        z = o.z - nlx * o.s + nlz * o.c; // 局部 → 世界
      }
    const d = Math.hypot(x, z);
    if (d > BOUND_R) {
      x *= BOUND_R / d;
      z *= BOUND_R / d;
    }
    return [x, z];
  }
  for (const o of OBST) {
    const dx = x - o.x,
      dz = z - o.z,
      d = Math.hypot(dx, dz),
      m = o.r + HERO_R;
    if (d < m && d > 1e-4) {
      x = o.x + (dx / d) * m;
      z = o.z + (dz / d) * m;
    }
  }
  const d = Math.hypot(x, z);
  if (d > BOUND_R) {
    x *= BOUND_R / d;
    z *= BOUND_R / d;
  }
  return [x, z];
}
// ?collaudit=1：从出生点朝每个物件中心走到底，量英雄（半径 HERO_R）和该物件真实网格的水平间隙（负 = 穿模，>0.25 = 空气墙）
if (params.has("collaudit"))
  setTimeout(() => {
    const v = new THREE.Vector3(),
      rows = [];
    for (const o of OBB) {
      const pts = [];
      room.children
        .filter(
          (c) => Math.hypot(c.position.x - o.x, c.position.z - o.z) < 0.35,
        )
        .forEach((g) =>
          g.traverse((m) => {
            if (!m.isMesh || m.material?.blending === THREE.AdditiveBlending)
              return;
            const a = m.geometry.attributes.position;
            for (
              let i = 0;
              i < a.count;
              i += Math.max(1, (a.count / 400) | 0)
            ) {
              v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
              if (v.y >= 0.15 && v.y <= 2.0) pts.push([v.x, v.z]);
            }
          }),
        );
      let x = L.hero.x,
        z = L.hero.z;
      for (let i = 0; i < 600; i++) {
        const dx = o.x - x,
          dz = o.z - z,
          d = Math.hypot(dx, dz) || 1;
        [x, z] = collide(x + (dx / d) * 0.03, z + (dz / d) * 0.03);
      }
      const gap =
        Math.min(...pts.map(([px, pz]) => Math.hypot(px - x, pz - z))) - HERO_R;
      rows.push(
        `${o.k}: stop=(${x.toFixed(2)},${z.toFixed(2)}) gap=${gap.toFixed(2)} box=[${o.x0.toFixed(2)},${o.x1.toFixed(2)}]x[${o.z0.toFixed(2)},${o.z1.toFixed(2)}]`,
      );
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      let x = L.hero.x,
        z = L.hero.z;
      for (let j = 0; j < 600; j++)
        [x, z] = collide(x + Math.cos(a) * 0.03, z + Math.sin(a) * 0.03);
      rows.push(
        `edge ${((a * 180) / Math.PI).toFixed(0)}°: r=${Math.hypot(x, z).toFixed(2)} at (${x.toFixed(2)},${z.toFixed(2)})`,
      );
    }
    rows.forEach((r) =>
      console.log("[collaudit " + (COLL_CIRCLE ? "circle" : "obb") + "] " + r),
    );
  }, 300);
function doJump() {
  jumpStart = true;
  vy = 4.6;
  jumps++;
  hooks.jump?.(jumps);
  if (OPT.guide && !ai.gone) {
    // 跳跃吐槽：3 / 5 / 6 次起，各一次，自动气泡，不打断操作
    const q =
      jumps === 3
        ? P03.jump3
        : jumps === 5
          ? P03.jump5
          : jumps >= 6 && !said.has("j6")
            ? P03.jump6
            : null;
    if (q && !said.has(q.text)) {
      said.add(q.text);
      if (jumps >= 6) said.add("j6");
      aiSay(q);
    }
  }
}
let sayChain = Promise.resolve(); // 自动气泡排队：连跳时三句吐槽依次出现，不叠在一起
const aiSay = (line) =>
  (sayChain = sayChain.then(() =>
    ai.gone ? null : hud.bubble(line, () => aiHead(), { wait: true }),
  ));
function moveHero(dt) {
  let ix = 0,
    iz = 0;
  if (ctl && !paused) {
    if (keys.has("KeyD") || keys.has("ArrowRight")) ix++;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) ix--;
    if (keys.has("KeyS") || keys.has("ArrowDown")) iz++;
    if (keys.has("KeyW") || keys.has("ArrowUp")) iz--;
  }
  if (ix || iz) {
    const l = Math.hypot(ix, iz),
      c = Math.cos(camYaw),
      s = Math.sin(camYaw);
    const dx = (ix * c + iz * s) / l,
      dz = (-ix * s + iz * c) / l,
      sp = 3.4;
    [hp.x, hp.z] = collide(hp.x + dx * sp * dt, hp.z + dz * sp * dt);
    faceTo(dx, dz, dt);
    walkPh += dt * 11;
    heroSpeed = sp;
    hud.ctlProgress("move");
  } else {
    walkPh = 0;
    heroSpeed = 0;
  }
  if (vy !== 0 || jumpY > 0) {
    vy -= 13 * dt;
    jumpY = Math.max(0, jumpY + vy * dt);
    if (jumpY === 0) {
      vy = 0;
      sfx.thud();
      hud.ctlProgress("jump");
    }
  }
  hp.y = jumpY + (hero.kind === "proc" ? Math.abs(Math.sin(walkPh)) * 0.05 : 0); // glb：走路起伏由动画管
}
function faceTo(dx, dz, dt) {
  const want = Math.atan2(dx, dz);
  let d = want - hero.group.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  hero.group.rotation.y += d * Math.min(1, dt * 12);
}

// ───── 残留 AI：P-02 靠近 + 绕一圈；之后跟随 / 带路 / 先进门 ─────
const aiP = ai.group.position,
  V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const aiHead = () => ai.focus().add(V3(0, 0.55, 0));
const heroHead = () => hp.clone().add(V3(0, 2.35, 0));
const PN = V3(-L.portal.x, 0, -L.portal.z).normalize(); // 门朝向房间中心的方向
const doorFront = V3(L.portal.x, 0, L.portal.z).addScaledVector(PN, 1.9);
const doorSide = V3(4.0, 0, -3.8); // 门左侧、路牌前：背景是较暗的石墙，AI 的加色光不会被门洞/地面强光吃掉（试过门洞前和门右侧都几乎看不见）
if (params.has("aip")) {
  const [x, z] = params.get("aip").split(",").map(Number);
  doorSide.set(x, 0, z);
} // 调试：门边站位
// ↑ 屏幕上在门前站位的右侧，背景是地面（避开门洞和墙面强光）
const doorIn = V3(L.portal.x, 0, L.portal.z).addScaledVector(PN, -0.4);
const ORBIT_R = OPT.morph ? 3.1 : 1.7,
  STOP_A = OPT.morph ? Math.atan2(-1.9, 2.4) : Math.atan2(1.0, 1.35); // morph：停在乱码团右后上方（参考 P02），只在团的背后绕，不挡住团
function aiP02(e) {
  // 0–1.6s 从黑暗深处飘近；1.6–5.6s 绕玩家整一圈，回到右前方停住
  const C = V3(hp.x, 0, hp.z),
    A = V3(
      C.x + Math.cos(STOP_A) * ORBIT_R,
      0,
      C.z + Math.sin(STOP_A) * ORBIT_R,
    );
  if (e < 1.6) {
    const k = THREE.MathUtils.smootherstep(e / 1.6, 0, 1);
    return V3(C.x + 5.5, 0, C.z - 5).lerp(A, k);
  }
  const k = THREE.MathUtils.smootherstep(Math.min(1, (e - 1.6) / 4), 0, 1);
  if (OPT.morph) {
    const a = STOP_A - (Math.PI - 0.9) * Math.sin(Math.PI * k);
    return V3(
      C.x + Math.cos(a) * ORBIT_R,
      0.3 * Math.sin(Math.PI * k),
      C.z + Math.sin(a) * ORBIT_R,
    );
  } // 从右后绕到左后再回来，始终在团后面
  const a = STOP_A + k * Math.PI * 2;
  return V3(C.x + Math.cos(a) * ORBIT_R, 0, C.z + Math.sin(a) * ORBIT_R);
}
function aiStep(dt, target, speed) {
  const d = target.clone().sub(aiP);
  d.y = 0;
  const l = d.length();
  if (l > 0.02) aiP.addScaledVector(d, Math.min(1, (speed * dt) / l));
  return l;
}
function aiGuide(dt) {
  if (ai.gone || state === "enter") return;
  const toHero = Math.hypot(aiP.x - hp.x, aiP.z - hp.z);
  if (doorPhase === "closed")
    aiStep(
      dt,
      V3(hp.x + 1.1, 0, hp.z - 0.9),
      2.2 * Math.min(1, Math.max(0, toHero - 1.2)),
    ); // 跟在身边
  else if (toHero < 4.5 || aiP.distanceTo(doorSide) < 0.3)
    aiStep(dt, doorSide, 1.5); // 往门边飘；落后太多就停下等
  if (dbg) dbg.dataset.ai = toHero.toFixed(1);
}

// ───── 门：打开 / 门前对白 / [E] 推门 / 进门过曝 ─────
function openDoor() {
  if (doorPhase !== "closed") return;
  doorPhase = "opening";
  portalT0 = vnow;
  hooks.checkpoint?.("P-04");
  console.log("[flow] 门打开（P-04）");
}
let portalT0 = 0;
const doorDist = () => Math.hypot(hp.x - L.portal.x, hp.z - L.portal.z);
const doorReady = () =>
  portalOpen >= 1 && (dialogDone || !OPT.guide || ai.gone) && state === "play";
async function playDoorDialog() {
  doorPhase = "talk";
  for (const line of P04.door) {
    if (line.pre) await hud.sleep(line.pre);
    await hud.bubble(
      line,
      () => (line.who === "player" ? heroHead() : aiHead()),
      { wait: true },
    );
  }
  dialogDone = true;
}
function tryDoor() {
  if (!doorReady() || doorDist() > DOOR_RANGE) return;
  enterDoor();
}
function enterDoor() {
  hud.prompt(null);
  ctl = false;
  setState("enter");
  sfx.whiteout();
  if (OPT.guide && !ai.gone) ai.fadeOut(vnow + 0.6, 1.4);
}
function tickEnter(e, dt) {
  // AI 先一步飘进门（0–1.2s），玩家跟进（0.9–2.3s），1.6s 起过曝全白，3.6s 交给 router（之后逐渐恢复到占位页）
  if (!ai.gone) aiStep(dt, doorIn, 3.2);
  if (e > 0.9) {
    const t2 = doorFront.clone().lerp(doorIn, Math.min(1, (e - 0.9) / 1.4));
    const d = t2.sub(hp);
    d.y = 0;
    if (d.length() > 0.01) {
      faceTo(d.x, d.z, dt);
      hp.x += d.x * Math.min(1, dt * 6);
      hp.z += d.z * Math.min(1, dt * 6);
      walkPh += dt * 11;
    }
  } else {
    const d = doorFront.clone().sub(hp);
    d.y = 0;
    const l = d.length();
    if (l > 0.05) {
      faceTo(d.x, d.z, dt);
      hp.addScaledVector(d, Math.min(1, (3.4 * dt) / l));
      walkPh += dt * 11;
    }
  }
  hud.whiteout(THREE.MathUtils.clamp((e - 1.6) / 0.5, 0, 1));
  if (e > 2.3) hero.group.visible = false;
  if (e > 3.6 && state === "enter") {
    setState("after");
    hooks.door?.();
  }
}

// ───── 坠落接 3D（验收报告 #6）：2D 坠落结束时乱码团继续往下掉，镜头跟着压下来，落在全黑房间的出生圆环上 → P-02 ─────
const DROP_T = 2.8,
  DROP_Y0 = 17,
  CAM_HOME = camera.position.clone(),
  FOV_HOME = camera.fov;
const blob = makeGlyphBlob(camera);
scene.add(blob.g);
const BY = blob.CENTER_Y;
let dropT0 = 0;
// 序章近景机位（P-02 / 身份确认 / 拼合）：同一俯角和焦距，只是推近到 24m、看向乱码团和角色之间；拼完 1.3 秒缓回定稿机位
const CLOSE_DIST = parseFloat(params.get("close_dist") || "24");
const camHome = () => ({
  pos: CAM_HOME.clone(),
  look: target.clone(),
  fov: FOV_HOME,
});
const camClose = () => {
  const look = V3(hp.x + 0.7, 1.35, hp.z - 0.3);
  return {
    pos: look
      .clone()
      .add(
        V3(0, Math.sin(CAM.pitch), Math.cos(CAM.pitch)).multiplyScalar(
          CLOSE_DIST,
        ),
      ),
    look,
    fov: FOV_HOME,
  };
};
let camAnim = null;
function camSet(p) {
  camera.position.copy(p.pos);
  camera.fov = p.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(p.look);
  camHold = true;
  camAnim = { from: p, to: p, t0: vnow, dur: 0 };
}
function camGo(to, dur) {
  const look = new THREE.Vector3(0, 0, -1)
    .applyQuaternion(camera.quaternion)
    .multiplyScalar(camera.position.distanceTo(to.look))
    .add(camera.position);
  camAnim = {
    from: { pos: camera.position.clone(), look, fov: camera.fov },
    to,
    t0: vnow,
    dur,
  };
  camHold = true;
}
function tickCam() {
  if (!camAnim || state === "drop") return;
  const k = camAnim.dur
    ? THREE.MathUtils.smootherstep(
        Math.min(1, (vnow - camAnim.t0) / camAnim.dur),
        0,
        1,
      )
    : 1;
  camera.position.lerpVectors(camAnim.from.pos, camAnim.to.pos, k);
  camera.fov = THREE.MathUtils.lerp(camAnim.from.fov, camAnim.to.fov, k);
  camera.updateProjectionMatrix();
  camera.lookAt(camAnim.from.look.clone().lerp(camAnim.to.look, k));
}
const blobPose = (opts) => blob.pose(vnow, opts);
function startDrop() {
  applyLight(0);
  hud.dark(false);
  hero.group.visible = false;
  ctl = false;
  ai.setTethered(false);
  aiP.copy(aiP02(0));
  doorPhase = "closed";
  portalOpen = 0;
  said.delete("landed");
  blob.reset();
  blob.g.visible = true;
  camHold = true;
  dropT0 = vnow;
  setState("drop");
  if (DROP_AT !== null) stateT -= DROP_AT; // 截图直达
}
const DROP_AT = params.has("drop_at")
  ? parseFloat(params.get("drop_at"))
  : null; // 调试：定格在 3D 坠落第 x 秒截图
function tickDrop(e) {
  if (DROP_AT !== null) e = Math.min(e, DROP_AT);
  const k = Math.min(1, e / DROP_T),
    land = THREE.MathUtils.smoothstep(k, 0.55, 1);
  const y = BY + (DROP_Y0 - BY) * Math.pow(1 - k, 1.7); // 一直往下掉，最后软着陆
  if (params.has("dlog"))
    console.log(
      "drop",
      e.toFixed(2),
      y.toFixed(2),
      camera.position
        .toArray()
        .map((v) => v.toFixed(1))
        .join(","),
    );
  blob.g.position.set(hp.x, y, hp.z);
  const shrink =
    !OPT.morph && e > DROP_T ? Math.max(0, 1 - (e - DROP_T) / 0.45) : 1;
  blobPose({ trail: 1 - k, alpha: shrink }); // 坠落中碎屑甩在上方，落地时收回到圆环四周
  // 镜头：从乱码团斜上方跟着往下压，后半段收回到定稿机位（看向从乱码团过渡到房间中心）
  const away = 1 - land,
    end = OPT.morph ? camClose() : camHome();
  camera.position
    .copy(end.pos)
    .add(V3(0, (y - BY) * 0.9 - 3 * away, -8 * away));
  camera.fov = THREE.MathUtils.lerp(32, end.fov, land);
  camera.updateProjectionMatrix();
  camera.lookAt(V3(hp.x, y, hp.z).lerp(end.look, land));
  ringGlow.intensity =
    2.2 + (e > DROP_T - 0.1 ? 6 * Math.max(0, 1 - (e - DROP_T) / 0.5) : 0); // 落地时圆环闪一下
  if (e > DROP_T - 0.05 && !said.has("landed")) {
    said.add("landed");
    hud.dark(true, 0.5);
    if (!OPT.morph) {
      hero.group.visible = true;
      hero.setOverride(glitchMat);
    }
  }
  if (e > DROP_T + 0.45) {
    if (OPT.morph) camSet(camClose());
    else {
      camHold = false;
      camSet(camHome());
    }
    if (!OPT.morph) {
      blob.g.visible = false;
      hero.setOverride(null);
    } // morph=0：落地即成形；默认：乱码团留着，确认后才拼成造型
    startP02({ fromDrop: true });
  }
}
// 确认后拼合（用户 11/3，参考 P03②）：乱码团碎成像素方块，按 鞋 → 腿 → 上衣 → 手臂 → 头 飞回拼成创建的造型（约 1.5 秒），然后房间点亮
function startAssemble() {
  blob.g.visible = true;
  blob.g.position.set(hp.x, BY, hp.z);
  blobPose();
  hero.group.visible = true;
  hero.setOverride(null);
  hero.setBuild(null);
  hero.group.updateMatrixWorld(true);
  blob.startAssemble(hero.stageMeshes());
  hero.setBuild([0, 0, 0, 0, 0]);
  setState("assemble");
}
function tickAssemble(e) {
  hero.setBuild(blob.tickAssemble(e));
  if (e > blob.DUR) {
    blob.g.visible = false;
    hero.setBuild(null);
    ringGlow.intensity = 6;
    lightRoom();
  }
}

// ───── 进入各阶段 ─────
function startP02({ fromDrop = false } = {}) {
  applyLight(0);
  hero.group.visible = !OPT.morph;
  ctl = false;
  ai.setTethered(false);
  aiP.copy(aiP02(0));
  doorPhase = "closed";
  portalOpen = 0;
  if (!fromDrop) hud.dark(true);
  if (OPT.morph && !fromDrop) camSet(camClose());
  if (OPT.morph) {
    if (!fromDrop) blob.reset();
    blob.g.visible = true;
    blob.g.position.set(hp.x, BY, hp.z);
  }
  setState("p02");
}
function startConfirm() {
  if (state !== "p02") {
    applyLight(0);
    hud.dark(true);
    ai.setTethered(false);
    aiP.copy(aiP02(99));
    if (OPT.morph) {
      hero.group.visible = false;
      blob.reset();
      blob.g.visible = true;
      blob.g.position.set(hp.x, BY, hp.z);
      camSet(camClose());
    }
  }
  setState("confirm");
  hooks.checkpoint?.("P-03");
  if (params.has("asm_at")) {
    onConfirmed();
    stateT -= parseFloat(params.get("asm_at"));
    return;
  } // 截图：直达拼装第 x 秒
  hooks.identity?.(() => onConfirmed());
}
function onConfirmed() {
  if (OPT.morph && blob.g.visible) return startAssemble(); // 先拼成造型，再点亮
  lightRoom();
}
function lightRoom() {
  setState("lit");
  lightTo(1, 1.2);
  hud.dark(false, 1.2);
  if (camHold) camGo(camHome(), 1.3);
  if (OPT.visits) hud.visits();
  if (!OPT.guide) ai.fadeOut(vnow + 0.4).then(() => openDoor());
}
function startPlay({ door = false, aiAway = false } = {}) {
  camAnim = null;
  if (camHold) {
    camHold = false;
    camera.fov = FOV_HOME;
    camera.updateProjectionMatrix();
  }
  applyLight(1);
  hud.dark(false);
  hero.group.visible = true;
  hero.setOverride(null);
  hero.setBuild(null);
  blob.g.visible = false;
  ctl = true;
  ctlT = vnow;
  setState("play");
  hud.ctlHint();
  if (aiAway || !OPT.guide) ai.kill();
  else ai.setTethered(false);
  if (door) {
    doorPhase = "open";
    portalOpen = 1;
  } else if (!OPT.doorWait && OPT.guide) openDoor();
}

function tickFlow(now, t, dt) {
  const e = now - stateT;
  if (lightAnim) {
    const k = Math.min(1, (now - lightAnim.t0) / lightAnim.dur);
    applyLight(
      THREE.MathUtils.lerp(lightAnim.from, lightAnim.to, k * k * (3 - 2 * k)),
    );
    if (k >= 1) lightAnim = null;
  }
  if (state === "drop") tickDrop(e);
  else if (blob.g.visible && state !== "assemble") blobPose(); // P-02 / 身份确认：乱码团在圆环上缓慢翻动
  if (state === "assemble")
    tickAssemble(
      params.has("asm_at") ? Math.min(e, parseFloat(params.get("asm_at"))) : e,
    );
  if (state === "p02") {
    aiP.copy(aiP02(e));
    if (OPT.aiLine && e > 1.0 && !said.has("ai_line")) {
      said.add("ai_line");
      hud.bubble(AI_LINE, () => aiHead());
    }
    if (e > 6.0) startConfirm();
  }
  if (state === "lit") {
    if (e > 1.3) startPlay();
  }
  if (state === "play") {
    moveHero(dt);
    if (OPT.guide) aiGuide(dt);
    if (
      OPT.guide &&
      doorPhase === "closed" &&
      OPT.doorWait &&
      (now - ctlT > 20 || said.has("j6"))
    )
      openDoor();
    if (
      OPT.guide &&
      doorPhase === "open" &&
      !dialogDone &&
      doorDist() < DOOR_RANGE
    )
      playDoorDialog();
    hud.prompt(
      doorReady() && doorDist() < DOOR_RANGE ? "<kbd>E</kbd>推门" : null,
      () => V3(doorFront.x, 2.6, doorFront.z),
    );
  }
  if (state === "enter") tickEnter(e, dt);
  if (doorPhase === "opening") {
    portalOpen = Math.min(1, (now - portalT0) / 1.8);
    if (portalOpen >= 1) {
      doorPhase = "open";
      if (!OPT.guide) toast("出口已开启", 1800);
    }
  }
  if (glitchUntil > 0 && state !== "lit") {
    if (now > glitchUntil) {
      hero.setOverride(null);
      glitchUntil = -1;
    } else hero.group.position.x += (Math.random() - 0.5) * 0.03;
  }
  tickPortal(t);
}
function tickPortal(t) {
  // 传送门：关闭态（流程模式下）门面压暗 + 缓慢呼吸，表示“未授权”；打开后提亮、光量涨起（S4 定稿逻辑，未改）
  const p = portalOpen,
    swell = p * (1 + 0.12 * Math.sin(t * 3.0)),
    stat = state === "static" || state === "wait";
  const closed = stat
    ? 1
    : THREE.MathUtils.lerp(
        0.42 + 0.06 * Math.sin(t * 1.2),
        1,
        Math.min(1, p * 2.5),
      );
  portal.mats.forEach((m, i) =>
    m.color
      .copy(portal.base[i])
      .multiplyScalar(closed * (1 + (i === 2 ? 0.8 : 1.9) * swell)),
  );
  portal.light.intensity =
    (40 + 130 * swell) *
    (stat ? 1 : 0.35 + 0.65 * closed) *
    (0.1 + 0.9 * lightK);
  portal.inner.uniforms.uGain.value = closed * (1 + 0.9 * swell);
  portal.lining.emissiveIntensity = 0.35 * closed * (1 + 1.2 * swell);
  portal.rect.intensity = 2.2 * closed * (1 + 1.5 * swell) * lightK;
  portal.floaters.forEach((q, i) => {
    const hm = q.userData.home;
    q.position.set(
      hm.x + 0.04 * Math.sin(t * 0.35 + i * 2.1),
      hm.y + 0.09 * Math.sin(t * 0.6 + i * 1.3),
      hm.z,
    );
    q.rotation.set(t * (0.15 + i * 0.03), t * (0.22 + i * 0.04), 0.3 * i);
  });
  portal.floatMat.color
    .copy(portal.floatBase)
    .multiplyScalar((0.75 + 0.25 * closed) * (1 + 1.3 * swell));
  portal.pixels.forEach((q, i) => {
    const hm = q.userData.home,
      ph = (t * (0.18 + (i % 5) * 0.05) + i * 0.137) % 1;
    q.position.set(
      hm.x + Math.sin(t * 1.3 + i) * 0.12 * p,
      THREE.MathUtils.lerp(hm.y, 0.3 + ph * portal.h * 0.95, p),
      hm.z + 0.05 * p,
    );
    q.rotation.z = p * (t * (0.5 + (i % 3) * 0.4) + i);
    q.visible = p > 0.02;
    q.scale.setScalar(p * (1 + 0.5 * Math.sin(t * 4 + i * 1.7) ** 2));
  });
}

// 点传送门：门开且（带路模式下）门前对白播完 → 推门（玩家自动走过去）
const ray = new THREE.Raycaster(),
  mouse = new THREE.Vector2();
function portalUnder(ev) {
  mouse.set(
    (ev.clientX / innerWidth) * 2 - 1,
    -(ev.clientY / innerHeight) * 2 + 1,
  );
  ray.setFromCamera(mouse, camera);
  return ray.intersectObject(portal.hit).length > 0;
}
canvas.addEventListener("pointermove", (ev) => {
  canvas.style.cursor = doorReady() && portalUnder(ev) ? "pointer" : "default";
});
canvas.addEventListener("click", (ev) => {
  if (drag?.moved > 4 || paused) return;
  if (doorReady() && portalUnder(ev)) enterDoor();
  else if (state === "static" && portalUnder(ev)) toast("进入下一幕", 0);
});

// ───── 调试 / 旧参数 ─────
if (params.has("look")) {
  const ci = +params.get("look").split(",")[0];
  if (HERO_COLORS[ci]) hero.setLook({ color: HERO_COLORS[ci].hex });
}
const autoClick = params.has("click") ? parseFloat(params.get("click")) : null; // 身份确认出现 N 秒后自动点「确认」
const legacyState = params.get("flow") === "0" ? "static" : params.get("state");
function startLegacy(s) {
  if (s === "static") {
    ai.setTethered(true);
    state = "static";
    return;
  }
  if (s === "ai") return startP02();
  if (s === "popup") return startConfirm();
  if (s === "build") return onConfirmed(); // 旧“生成扫描”已由身份确认替代：直接进入点亮
  if (s === "fade") {
    startPlay();
    ai.fadeOut(0).then(() => openDoor());
    return;
  }
  if (s === "done") {
    startPlay({ door: true, aiAway: !OPT.guide });
    if (OPT.guide) aiP.copy(doorSide);
    dialogDone = true;
    return;
  }
}
if (params.has("fade")) {
  ai.setFadeProgress(parseFloat(params.get("fade")));
  state = "static";
}

// ───── 给 router 的接口 ─────
const roomApi = {
  hooks,
  OPT,
  legacy: legacyState || params.has("fade") ? legacyState || "static" : null,
  startLegacy,
  idle(appearance) {
    if (appearance) hero.setAppearance(appearance);
    applyLight(1);
    hud.dark(false);
    ai.setTethered(true);
    aiP.set(L.blob.x, 0, L.blob.z);
    state = "wait";
  },
  enter(cp, appearance, { drop = false } = {}) {
    if (appearance) hero.setAppearance(appearance);
    hp.set(L.hero.x, 0, L.hero.z);
    hero.group.rotation.y = 0;
    if (cp === "P-02" && drop && OPT.fall3d) return startDrop();
    if (cp === "P-03") return startConfirm();
    if (cp === "P-04") {
      startPlay({ door: true });
      if (OPT.guide) aiP.copy(doorSide);
      return;
    }
    return startP02();
  },
  setAppearance(app, { glitch = true } = {}) {
    if (!glitch) return hero.setAppearance(app);
    hero.setOverride(glitchMat);
    glitchUntil = vnow + 0.4;
    setTimeout(() => hero.setAppearance(app), 150);
  },
  setPaused(b) {
    paused = b;
    fieldSession?.pause();
    keys.clear();
    if (b) hud.prompt(null);
  },
  get paused() {
    return paused;
  },
  get escAllowed() {
    return (
      (state === "field" && !fieldSession?.modal) ||
      ["play", "static", "wait"].includes(state) ||
      state === "lit"
    );
  },
  get state() {
    return state;
  },
  setVisible(b) {
    visible = b;
    fieldSession?.setVisible(b);
  },
  setBloom(k) {
    bloomK = k;
    bloom.strength = BLOOM.strength * k;
  },
  setQuality(q) {
    const pr = { low: 0.75, mid: 1 }[q] ?? Math.min(devicePixelRatio, 2);
    if (renderer.getPixelRatio() === pr) return;
    renderer.setPixelRatio(pr);
    composer.setPixelRatio?.(pr);
    bloomComposer.setPixelRatio?.(pr);
    resize();
  }, // 08 画质：低 / 中 / 高 = 渲染分辨率（高 = 定稿）
  autoConfirmAfter: autoClick,
  debugPlay(app) {
    if (app) hero.setAppearance(app);
    hp.set(L.hero.x, 0, L.hero.z);
    aiP.copy(aiP02(99));
    startPlay();
    if (params.has("walk")) {
      const [x, z] = params.get("walk").split(",").map(Number);
      [hp.x, hp.z] = collide(x, z);
    }
    const wt = params.get("walkto"); // 碰撞截图：从出生点朝某物件（或 edge:角度）一直走，停在被挡住的位置并朝向它
    if (wt) {
      const o = OBB.find((b) => b.k === wt),
        a = wt.startsWith("edge:")
          ? (parseFloat(wt.slice(5)) * Math.PI) / 180
          : null;
      for (let i = 0; i < 600; i++) {
        const dx = o ? o.x - hp.x : Math.cos(a),
          dz = o ? o.z - hp.z : Math.sin(a),
          d = Math.hypot(dx, dz) || 1;
        [hp.x, hp.z] = collide(hp.x + (dx / d) * 0.03, hp.z + (dz / d) * 0.03);
      }
      const dx = o ? o.x - hp.x : Math.cos(a),
        dz = o ? o.z - hp.z : Math.sin(a);
      hero.group.rotation.y = Math.atan2(dx, dz);
    }
  },
  debugJump(n) {
    for (let i = 0; i < n; i++) doJump();
  },
  debugWalk(x, z) {
    [hp.x, hp.z] = collide(x, z);
  },
  debugDoor(phase) {
    if (phase === "open") {
      doorPhase = "open";
      portalOpen = 1;
    }
    if (phase === "talk") playDoorDialog();
    if (phase === "ready") {
      doorPhase = "open";
      portalOpen = 1;
      dialogDone = true;
    }
    if (phase === "enter") enterDoor();
    if (phase === "near") {
      hp.copy(doorFront).addScaledVector(PN, 1.3);
      hp.y = 0;
    }
  },
  debugAi(p) {
    aiP.copy(p === "side" ? doorSide : p === "front" ? doorFront : aiP);
  },
  hud,
  enterChapter1(data) {
    if (fieldSession) return fieldSession;
    ai.group.visible = false;
    blob.g.visible = false;
    ringGlow.intensity = 0;
    camHold = true;
    camAnim = null;
    ctl = false;
    hemi.color.set("#bfc6e4");
    hemi.groundColor.set("#8d7a86");
    hemi.intensity = 1.9;
    key.color.set("#fff0df");
    key.intensity = 3.0;
    key.position.set(-8, 12, 8);
    renderer.shadowMap.type = THREE.VSMShadowMap;
    key.shadow.map?.dispose();
    key.shadow.map = null;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 4;
    key.shadow.blurSamples = 12;
    key.shadow.bias = -0.0002;
    key.target.position.set(0, 0.8, -2);
    scene.add(key.target);
    Object.assign(key.shadow.camera, {
      left: -10,
      right: 10,
      top: 10,
      bottom: -10,
      near: 0.1,
      far: 45,
    });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = 0.025;
    scene.background = new THREE.Color("#21192f");
    scene.fog = null;
    renderer.toneMappingExposure = 1.15;
    bloom.strength = 0.12;
    bloom.threshold = 1.1;
    camera.near = 0.1;
    camera.far = 200;
    camera.updateProjectionMatrix();
    room.visible = false;
    hud.dark(false);
    hud.whiteout(0);
    hud.clear();
    hero.group.visible = true;
    if (data?.appearance) hero.setAppearance(data.appearance);
    setState("field");
    fieldSession = mountChapterRoom({
      scene,
      camera,
      params,
      heroGroup: hero.group,
      initial: data?.flags?.ch1Room,
      onSave: (ch1Room) => hooks.chapterRoomSave?.(ch1Room),
      isPaused: () => paused,
      sensitivity: () => hooks.sensitivity?.() || 1,
    });
    return fieldSession;
  },
};
window.__room = roomApi;
if (params.get("meshy") === "1")
  roomApi.inspectPreset = () => ({
    model: hero.group.userData.presetModel,
    motion: hero.motion,
    position: hero.group.position.toArray(),
  });

// P-02 出生圆环的冷光：只在房间没亮时补一点（lightK=1 时为 0，不影响定稿画面）
const ringGlow = new THREE.PointLight("#7FB8FF", 0, 4.5, 2);
ringGlow.position.set(L.hero.x, 0.5, L.hero.z);
scene.add(ringGlow);
let ffLeft = params.has("ff") ? parseFloat(params.get("ff")) : 0; // 调试：?ff=秒 先快进流程再渲染（无头截图时钟太慢）
let fieldSession = null;
renderer.setAnimationLoop(() => {
  if (ffLeft > 0) {
    const st = 1 / 30;
    for (let n = 0; n < 900 && ffLeft > 0; n++) {
      vnow += st;
      ai.update(vnow, vnow);
      tickFlow(vnow, vnow, st);
      ffLeft -= st;
    }
  }
  if (state !== "drop" && state !== "field")
    ringGlow.intensity = (1 - lightK) * 2.2;
  const now = clock.getElapsedTime(),
    rawDt = Math.min(0.25, Math.max(0, now - last)),
    dt = Math.min(0.05, rawDt);
  last = now;
  if (!paused) vnow += rawDt;
  const t = tFreeze ?? now;
  if (dbg)
    dbg.textContent = `t=${vnow.toFixed(2)} state=${state} door=${doorPhase} portal=${portalOpen.toFixed(2)} ai=${dbg.dataset.ai || ""} jumps=${jumps} ${JSON.stringify(ai.debugInfo())}\n${dbg.dataset.log || ""}`;
  controls?.update();
  if (!paused && state === "field" && fieldSession)
    fieldSession.tick(Math.min(rawDt, 0.25));
  else if (!paused) {
    ai.update(t + 5, vnow);
    tickFlow(vnow, t, dt);
  } // AI 动画时间 +5s：避开开场那段“低压变暗”
  if (!paused && !params.has("anim")) {
    hero.animate(state === "field" ? Math.min(rawDt, 0.25) : dt, {
      speed:
        state === "field"
          ? fieldSession?.speed?.() || 0
          : state === "enter"
            ? 3.4
            : heroSpeed,
      air: state === "field" ? fieldSession?.air() : jumpY > 0 || vy !== 0,
      jumpStart: state === "field" ? fieldSession?.consumeJump() : jumpStart,
    });
    jumpStart = false;
  }
  if (state !== "field") {
    tickCam();
    applyCam();
  }
  fillDir();
  hud.tick();
  if (params.has("glblog") && ++dbgFrames === 20) {
    let n = 0,
      v = 0,
      sc = [];
    hero.group.traverse((o) => {
      if (o.isMesh) {
        n++;
        if (o.visible) v++;
        if (sc.length < 3) sc.push(o.scale.x.toFixed(2));
      }
    });
    let p = hero.group.parent;
    console.log(
      "[hero@20]",
      state,
      "vis",
      hero.group.visible,
      "inScene",
      !!p,
      p?.type,
      "meshes",
      n,
      v,
      sc.join(","),
      JSON.stringify(hero.group.getWorldPosition(new THREE.Vector3())),
      "scale",
      hero.group.scale.x,
    );
  }
  if (params.has("herocam")) {
    const k = parseFloat(params.get("herocam")) || 1;
    camera.fov = 22;
    camera.updateProjectionMatrix();
    camera.position.set(hp.x + 2.2 * k, 2.2 * k, hp.z + 7.5 * k);
    camera.lookAt(hp.x, 1.05, hp.z);
  } // 调试：靠近看角色
  tickMaterials(t);
  if (!visible) return;
  if (params.get("bloom") !== "0" && bloom.strength > 0) renderBloom(); // 强度为 0 时不再空渲一整遍光晕
  composer.render();
});

bootRouter(roomApi);
if (params.has("anim"))
  hero.ready.then(() =>
    hero.pose(params.get("anim"), parseFloat(params.get("anim_t") || "0")),
  ); // 调试：动画定格
hero.ready.then((ok) => {
  console.log(
    "[hero]",
    hero.kind,
    ok ? "glb 缩放 " + hero.glbScale.toFixed(3) : "",
  );
  if (params.has("glblog"))
    (() => {
      const b = new THREE.Box3().setFromObject(hero.group, true);
      let n = 0,
        v = 0;
      hero.group.traverse((o) => {
        if (o.isMesh) {
          n++;
          if (o.visible) v++;
        }
      });
      console.log(
        "[hero] bbox",
        JSON.stringify(b.min),
        JSON.stringify(b.max),
        "meshes",
        n,
        "visible",
        v,
        "grp",
        hero.group.visible,
        JSON.stringify(hero.group.position),
      );
    })();
});
