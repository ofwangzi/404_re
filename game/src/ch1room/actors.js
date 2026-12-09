// U1-01 模型装载 + U1-02 动画控制层。
// 拼法参照 game/src/field/actors.js：包围盒高度缩放、脚底对齐 y=0、髋骨钉回站位。
// 动画只用四个 glb 自带的 clip（§3.3 已核对：
//   尼尔 run/walk/crossover_dribble/idle/basketball_shot
//   老张 jump/play_mobile_game/idle/sit/fold_arms/run/walk/wait/standing_relax/turn
//   zwhy wait/jump/run/walk/sit/idle
//   稞子哥 idle/wait/walk）
// 模型缺的动作（点头 / 摇头 / 拍桌 / 握拳 / 拉伸 / 掀布）用程序动画顶上，
// 骨骼接口留在这里，以后补了动画直接替换 behaviors.js 里的 clip 即可。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { NPCS, SPOTS, SPAWN, STOOL, ZHANG_OPEN, NEIL_BOSS } from './layout.js';

const loader = new GLTFLoader();
const asset = (...parts) => (import.meta.env?.BASE_URL || './') + parts.map(encodeURIComponent).join('/');

export const MODEL_REST_YAW = 0;
export const NPC_HEIGHT = 1.75 * 1.5; // 2.625m，美术复核放大 1.5 倍
export const FACE_BLEND = 0.3;
export const holderYaw = (desired, rest = MODEL_REST_YAW) => {
  const y = desired - rest;
  return Math.atan2(Math.sin(y), Math.cos(y));
};
export const faceYaw = (spot, mode = 'blend') => {
  const dx = SPAWN.x - spot.x, dz = SPAWN.z - spot.z;
  const hero = Math.atan2(dx, dz);
  if (mode === 'hero') return hero;
  if (mode === 'camera') return 0;
  return Math.atan2(Math.sin(hero), Math.cos(hero)) * FACE_BLEND;
};

// 默认锚点：U1-01 §3 站位。老张开张前坐小凳（U1-02 §3.2 / §3.3）。
export function defaultAnchors() {
  return {
    neil: { ...SPOTS.neil },
    zhang: { ...STOOL },
    zwhy: { ...SPOTS.zwhy },
    kezi: { ...SPOTS.kezi },
  };
}
export function anchorFor(id, { open = new Set(), variant = 'A', stage = null } = {}) {
  if (id === 'zhang' && open.has('zhang')) return { ...ZHANG_OPEN };
  if (id === 'neil' && (stage === '1-3' || stage === '1-B')) return { ...NEIL_BOSS[variant] };
  return defaultAnchors()[id];
}

const resolveHips = (root) => {
  let found = null;
  root.traverse((o) => {
    if (found || !o?.name) return;
    if (/hips$/i.test(String(o.name).replace(/[:_\s-]/g, ''))) found = o;
  });
  return found;
};
const findBone = (root, re) => {
  let found = null;
  root.traverse((o) => {
    if (found || !o?.name) return;
    if (re.test(String(o.name).replace(/[:_\s-]/g, ''))) found = o;
  });
  return found;
};

function nameTag(text) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 72;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(28,30,34,.80)'; g.fillRect(0, 0, 320, 72);
  g.strokeStyle = 'rgba(200,196,214,.75)'; g.lineWidth = 3; g.strokeRect(2, 2, 316, 68);
  g.fillStyle = '#f6f3ec'; g.font = '600 34px "Microsoft YaHei", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 160, 38);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  s.position.y = 3.12; s.scale.set(1.85, 0.42, 1);
  return s;
}

function blockPerson(name, color) {
  const K = 1.5;
  const g = new THREE.Group();
  const m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true });
  const body = m(color), head = m('#e3cdb6'), legs = m('#9a98a4');
  const rb = (w, h, d) => new THREE.BoxGeometry(w * K, h * K, d * K);
  const add = (geo, mat, x, y, z) => {
    const o = new THREE.Mesh(geo, mat); o.position.set(x * K, y * K, z * K);
    o.castShadow = true; o.receiveShadow = true; g.add(o); return o;
  };
  add(rb(0.52, 0.72, 0.34), body, 0, 1.06, 0);
  add(new THREE.SphereGeometry(0.23 * K, 14, 10), head, 0, 1.62, 0);
  for (const x of [-0.14, 0.14]) add(rb(0.16, 0.6, 0.18), legs, x, 0.32, 0);
  for (const x of [-0.36, 0.36]) add(rb(0.14, 0.6, 0.18), body, x, 1.06, 0);
  g.add(nameTag(name));
  g.userData.placeholder = true;
  return g;
}

function dress(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    for (const m of [].concat(o.material).filter(Boolean)) {
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      m.needsUpdate = true;
    }
  });
}

function aliasIdle(actions) {
  const names = Object.keys(actions);
  if (!actions.idle) {
    const n = names.find((k) => /idle|stand|relax|breath/i.test(k));
    if (n) actions.idle = actions[n];
  }
  return actions;
}

// 骨骼位姿：把受控骨骼每帧复原到绑定姿势，再叠加转头 / 程序动作 / 呼吸。
const AX = {
  x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1),
};
function rot(bone, axis, angle) {
  if (!bone || !angle) return;
  bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(AX[axis], angle));
}

function makePose(n) {
  const { root, bones } = n;
  // restQ 是绑定姿势（占位人 / 首帧兜底）。真实运行时每帧由 npcs.update() 先把
  // mixer 算出的骨骼姿态记进 frameQ，pose() 在「动画结果之上」叠加转头 / 程序动作，
  // 否则把骨骼复位到绑定姿势会把 glb 动画整段擦掉。
  const restQ = new Map();
  for (const b of Object.values(bones)) if (b) restQ.set(b, b.quaternion.clone());
  const frameQ = new Map();
  n.frameQ = frameQ;
  const rootY = root.position.y;
  return ({ lookYaw = 0, lookPitch = 0, proc = null, procT = 0, breath = 0, lean = 0, sit = 0 } = {}) => {
    for (const b of Object.values(bones)) {
      if (!b) continue;
      const q = frameQ.get(b) || restQ.get(b);
      if (q) b.quaternion.copy(q);
    }
    // 呼吸：上身缩放约 1%（§2.1 ambient）
    n.holder.scale.y = 1 + breath;
    // 转头：头最多 60°，超出部分转上身（§3.1）
    const max = THREE.MathUtils.degToRad(60);
    const hy = THREE.MathUtils.clamp(lookYaw, -max, max);
    const rest = lookYaw - hy;
    if (bones.head) rot(bones.head, 'y', hy);
    if (bones.neck) rot(bones.neck, 'y', hy * 0.28);
    if (bones.spine2) rot(bones.spine2, 'y', rest * 0.65);
    if (bones.head) rot(bones.head, 'x', lookPitch);
    if (lean) { root.rotation.x = lean; } else root.rotation.x = 0;
    // 程序动画：模型缺的动作先用程序顶上
    const s = Math.sin(Math.PI * Math.min(1, Math.max(0, procT)));
    switch (proc) {
      case 'nod':       rot(bones.head, 'x', 0.42 * s); break;
      case 'shake':     rot(bones.head, 'y', 0.5 * Math.sin(procT * Math.PI * 6) * (1 - procT)); break;
      case 'slapTable': rot(bones.spine2, 'x', -0.32 * s); rot(bones.rightArm, 'x', -0.7 * s); break;
      case 'fist':      rot(bones.leftArm, 'x', -0.35 * s); rot(bones.rightArm, 'x', -0.35 * s); rot(bones.spine1, 'x', -0.1 * s); break;
      case 'stretch':   rot(bones.spine2, 'x', 0.24 * s); rot(bones.leftArm, 'z', -0.6 * s); rot(bones.rightArm, 'z', 0.6 * s); break;
      case 'standUp':   rot(bones.spine2, 'x', -0.2 * (1 - procT)); break;
      // 1-2 回房：从背对转成正面（转身由 npcAI 的 bodyYaw 完成，这里补上身）
      case 'turnFront': rot(bones.spine2, 'y', s * 0.5); rot(bones.head, 'y', s * 0.22); break;
      // 1-3 回房：稞子哥停下健步走、回到工位前（位移由 makePath('backToDesk') 完成）
      case 'backToDesk': rot(bones.spine2, 'x', 0.16 * s); rot(bones.head, 'x', -0.14 * s); break;
      case 'lookAtDoor': rot(bones.head, 'y', 0.3 * s); break;
      // 深化轮：左右张望（尼尔待机 / 玩家久留时的「注意到你了」）
      case 'lookAround': {
        const w = Math.sin(procT * Math.PI * 2) * s;
        rot(bones.head, 'y', 0.46 * w);
        rot(bones.spine2, 'y', 0.14 * w);
        break;
      }
      default: break;
    }
    // 坐姿时整体下沉一点点，避免悬在凳面上
    root.position.y = rootY - sit;
  };
}

function place(entry, parent, anchors, rest = MODEL_REST_YAW, mode = 'blend') {
  const a = anchors[entry.id] || SPOTS[entry.id];
  entry.wantYaw = faceYaw(a, mode);
  entry.holder.position.set(a.x, 0, a.z);
  entry.holder.rotation.y = entry.placeholder ? entry.wantYaw : holderYaw(entry.wantYaw, rest);
  parent.add(entry.holder);
  return entry;
}

async function loadRig(npc, want) {
  const url = asset('npc', 'ch1', npc.file);
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  dress(root);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const h = Math.max(0.2, box.max.y - box.min.y);
  const scale = NPC_HEIGHT / h;
  root.scale.setScalar(scale);
  root.position.y = -box.min.y * scale;

  const holder = new THREE.Group(); holder.add(root);
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clip of gltf.animations) {
    const a = mixer.clipAction(clip);
    a.setLoop(THREE.LoopRepeat, Infinity);
    actions[clip.name] = a;
  }
  aliasIdle(actions);
  const idle = actions.idle || Object.values(actions)[0] || null;
  if (idle) { idle.reset().setEffectiveWeight(1).play(); mixer.update(0); }

  const hips = resolveHips(root);
  if (hips) { root.position.x = -hips.position.x * scale; root.position.z = -hips.position.z * scale; }

  const bones = {
    hips,
    head: findBone(root, /head$/i),
    neck: findBone(root, /neck$/i),
    spine2: findBone(root, /spine2$/i),
    spine1: findBone(root, /spine1$/i),
    leftArm: findBone(root, /leftarm$/i),
    rightArm: findBone(root, /rightarm$/i),
  };
  const rig = {
    ...npc, holder, root, mixer, actions, bones, scale, bindHeight: h,
    placeholder: false, wantYaw: want, url,
    clips: gltf.animations.map((c) => c.name), state: '已加载',
    current: idle ? (actions.idle ? 'idle' : gltf.animations[0].name) : null,
    mode: 'ambient', modeLabel: '',
  };
  rig.setPose = makePose(rig);
  return rig;
}

export function loadNpcs(parent, { restOverride = null, faceMode = 'blend', anchors = defaultAnchors() } = {}) {
  const restFor = (npc) => Number.isFinite(restOverride) ? restOverride : (npc.restYaw ?? MODEL_REST_YAW);
  const byId = {};
  for (const npc of NPCS) {
    const a = anchors[npc.id] || SPOTS[npc.id];
    const want = faceYaw(a, faceMode);
    byId[npc.id] = place({
      ...npc, holder: blockPerson(npc.name, npc.color), mixer: null, actions: {},
      bones: {}, setPose: () => {}, placeholder: true, wantYaw: want,
      url: asset('npc', 'ch1', npc.file), clips: [], state: '占位人',
      current: null, mode: 'ambient', modeLabel: '',
    }, parent, anchors, restFor(npc), faceMode);
  }

  const ready = Promise.all(NPCS.map(async (npc) => {
    const want = byId[npc.id].wantYaw;
    try {
      const rig = await loadRig(npc, want);
      parent.remove(byId[npc.id].holder);
      byId[npc.id] = place(rig, parent, anchors, restFor(npc), faceMode);
    } catch (e) {
      console.warn('[ch1room] NPC 模型加载失败，保留占位人：', npc.name, e);
      byId[npc.id].state = '占位人（模型加载失败）';
      byId[npc.id].error = String(e?.message || e);
    }
  }));

  const api = {
    byId, ready, anchors,
    get report() {
      return Object.fromEntries(Object.entries(byId).map(([k, n]) => [k, {
        name: n.name, state: n.state, url: n.url, placeholder: n.placeholder,
        scale: n.scale ? +n.scale.toFixed(3) : null, bindHeight: n.bindHeight ? +n.bindHeight.toFixed(3) : null,
        yaw: +n.holder.rotation.y.toFixed(3), wantYaw: +n.wantYaw.toFixed(3),
        restYaw: n.restYaw ?? null, height: NPC_HEIGHT, clips: n.clips, error: n.error || null,
        clip: n.current, mode: n.mode, modeLabel: n.modeLabel,
        x: +n.holder.position.x.toFixed(2), z: +n.holder.position.z.toFixed(2),
      }]));
    },
    // 播放 glb clip；缺动作时退回 idle，返回实际播放的名字
    playClip(id, name, { fade = 0.2, speed = 1 } = {}) {
      const n = byId[id];
      if (!n?.mixer) return null;
      const a = n.actions[name] || n.actions.idle;
      if (!a) return null;
      const actual = n.actions[name] ? name : 'idle';
      if (n.current !== actual) {
        const prev = n.actions[n.current];
        if (prev && prev !== a) prev.fadeOut(fade);
        a.reset().setEffectiveWeight(1).setEffectiveTimeScale(speed).fadeIn(fade).play();
        n.current = actual;
      } else a.setEffectiveTimeScale(speed);
      return actual;
    },
    toIdle(id, fade = 0.2) { return api.playClip(id, 'idle', { fade }); },
    setYaw(id, yaw) { if (byId[id]) byId[id].holder.rotation.y = yaw; return byId[id]?.holder.rotation.y; },
    getYaw(id) { return byId[id]?.holder.rotation.y || 0; },
    setAnchor(id, x, z) { if (byId[id]) byId[id].holder.position.set(x, 0, z); },
    getAnchor(id) { const p = byId[id]?.holder.position; return p ? { x: p.x, z: p.z } : null; },
    pose(id, opts) { byId[id]?.setPose?.(opts); },
    mark(id, mode, label = '') { if (byId[id]) { byId[id].mode = mode; byId[id].modeLabel = label; } },
    update(dt) {
      for (const n of Object.values(byId)) {
        if (!n.mixer) continue;
        n.mixer.update(dt);
        // 记录本帧动画算出的骨骼姿态，供 pose() 叠加（顺序：先 update 再 npcAI.update）
        if (n.frameQ) for (const b of Object.values(n.bones)) if (b) n.frameQ.set(b, b.quaternion.clone());
      }
    },
  };
  return api;
}
