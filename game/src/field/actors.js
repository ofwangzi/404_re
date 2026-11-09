import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const RB = (w, h, d) => new RoundedBoxGeometry(w, h, d, 2, 0.08);
const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78, metalness: 0.02 });
const _v = new THREE.Vector3();
const asset = (...parts) => (import.meta.env?.BASE_URL || './') + parts.map(encodeURIComponent).join('/');
export const NIEL_URL = asset('npc', '主线', '信仰尼尔.glb');
export const SNIPER_URL = asset('npc', '彩蛋', '冷漠杀手.glb');
// Tripo 的 Mixamo 骨骼在静止时面朝 -X。交互朝向仍用占位人的 yaw，再补上这个静止朝向。
export const MODEL_REST_YAW = -Math.PI / 2;
export function holderYaw(desired) {
  const y = desired - MODEL_REST_YAW;
  return Math.atan2(Math.sin(y), Math.cos(y));
}
export function resolveHips(root) {
  let found = null;
  root.traverse?.((o) => {
    if (found || !o?.name) return;
    if (/hips$/i.test(String(o.name).replace(/[:_\s-]/g, ''))) found = o;
  });
  return found;
}

function tag(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(28,30,34,.78)'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#f6f3ec'; g.font = '600 28px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 128, 34);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  s.position.y = 2.15; s.scale.set(1.8, 0.45, 1); return s;
}
function blockPerson(name, colors) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(RB(0.46, 0.62, 0.28), mat(colors.body)); body.position.y = 1.05; body.castShadow = true; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), mat(colors.head)); head.position.y = 1.55; head.castShadow = true; g.add(head);
  for (const x of [-0.12, 0.12]) {
    const leg = new THREE.Mesh(RB(colors.wide ? 0.16 : 0.12, 0.55, 0.16), mat(colors.legs));
    leg.position.set(x, 0.32, 0); leg.castShadow = true; g.add(leg);
  }
  g.add(tag(name));
  g.userData.placeholder = true;
  return g;
}

function skinnedMinY(mesh) {
  const pos = mesh.geometry.attributes.position;
  const si = mesh.geometry.attributes.skinIndex;
  const sw = mesh.geometry.attributes.skinWeight;
  if (!pos || !si || !sw) return null;
  mesh.skeleton.update();
  const bones = mesh.skeleton.boneMatrices;
  const step = Math.max(1, Math.floor(pos.count / 2800));
  let minY = Infinity;
  for (let i = 0; i < pos.count; i += step) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    let sx = 0, sy = 0, sz = 0;
    for (let k = 0; k < 4; k++) {
      const w = sw.getComponent(i, k);
      if (w < 0.001) continue;
      const o = si.getComponent(i, k) * 16;
      sx += (bones[o] * x + bones[o + 4] * y + bones[o + 8] * z + bones[o + 12]) * w;
      sy += (bones[o + 1] * x + bones[o + 5] * y + bones[o + 9] * z + bones[o + 13]) * w;
      sz += (bones[o + 2] * x + bones[o + 6] * y + bones[o + 10] * z + bones[o + 14]) * w;
    }
    _v.set(sx, sy, sz).applyMatrix4(mesh.matrixWorld);
    if (_v.y < minY) minY = _v.y;
  }
  return minY;
}

function poseClip(rig, name, ratio) {
  const action = rig.actions[name];
  if (!action) return null;
  for (const a of Object.values(rig.actions)) a.stop();
  action.reset();
  action.enabled = true;
  action.setEffectiveWeight(1);
  action.setLoop(name === 'sit' ? THREE.LoopOnce : THREE.LoopRepeat, name === 'sit' ? 1 : Infinity);
  action.clampWhenFinished = name === 'sit';
  action.play();
  rig.mixer.setTime(Math.max(0, action.getClip().duration * ratio));
  rig.cur = name;
  return action;
}

function pin(rig) {
  const hips = resolveHips(rig.root);
  if (!hips) return;
  rig.root.position.x = -hips.position.x * rig.scale;
  rig.root.position.z = -hips.position.z * rig.scale;
}
function aliasClips(actions) {
  const names = Object.keys(actions);
  const pick = (re) => names.find((n) => re.test(n));
  if (!actions.idle) { const n = pick(/idle|stand|relax/i); if (n) actions.idle = actions[n]; }
  if (!actions.sit) { const n = pick(/^sit|sitting/i); if (n) actions.sit = actions[n]; }
  return actions;
}
function dressImported(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false;
    for (const m of [].concat(o.material).filter(Boolean)) {
      if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
      m.needsUpdate = true;
    }
  });
}

async function loadBound(url) {
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  dressImported(root);
  const meshes = [];
  root.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  if (!meshes.length) throw new Error('模型没有蒙皮网格');
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
  aliasClips(actions);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const bindHeight = Math.max(0.2, box.max.y - box.min.y);
  const scale = 1.75 / bindHeight;
  root.scale.setScalar(scale);
  const holder = new THREE.Group();
  holder.add(root);
  const rig = { root, holder, mixer, actions, meshes, scale, bindHeight, clips: gltf.animations.map((c) => c.name), cur: null, plant: 0 };
  poseClip(rig, actions.idle ? 'idle' : rig.clips[0], 0);
  pin(rig);
  holder.updateMatrixWorld(true);
  const base = Math.min(...meshes.map(skinnedMinY).filter((v) => v != null));
  rig.plant = Number.isFinite(base) ? -base : 0;
  root.position.y += rig.plant;
  const feet = {};
  for (const name of rig.clips) {
    let minY = Infinity, maxY = -Infinity;
    const action = actions[name];
    const dur = action.getClip().duration;
    for (let i = 0; i <= 7; i++) {
      poseClip(rig, name, i / 7);
      pin(rig);
      holder.updateMatrixWorld(true);
      for (const mesh of meshes) {
        const y = skinnedMinY(mesh);
        if (y == null) continue;
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
    }
    feet[name] = { minY: +minY.toFixed(3), maxY: +maxY.toFixed(3), duration: +dur.toFixed(3) };
  }
  rig.feet = feet;
  const sink = Math.min(0, ...Object.values(feet).map((f) => f.minY));
  rig.sink = +sink.toFixed(3);
  if (sink < -0.01) root.position.y += -sink;
  poseClip(rig, actions.idle ? 'idle' : rig.clips[0], 0.2);
  pin(rig);
  return rig;
}

export function createCast(parent, ball) {
  const neil = blockPerson('尼尔', { body: '#c8c6c2', head: '#d9c6b4', legs: '#8e9096', wide: true });
  const kezi = blockPerson('稞子哥', { body: '#e6e2d8', head: '#d7c4ae', legs: '#b7b1a6' });
  const aw = blockPerson('无敌AW', { body: '#d5dbe3', head: '#d8c8b6', legs: '#9aa3b0' });
  const sniper = blockPerson('冷漠杀手', { body: '#b7b9c0', head: '#d5c4b2', legs: '#6e7278' });
  const gun = new THREE.Mesh(RB(0.12, 0.1, 0.7), mat('#9fd7e8')); gun.position.set(0.32, 1.2, 0.15); sniper.add(gun);
  for (const p of [neil, kezi, aw, sniper]) parent.add(p);
  const report = { neil: { url: NIEL_URL, state: '未加载' }, sniper: { url: SNIPER_URL, state: '未加载' }, kezi: '白模占位', aw: '白模占位' };
  let neilRig = null, sniperRig = null, phase = 0, forced = null;
  async function swap(slot, url, current) {
    const rig = await loadBound(url);
    current.visible = false;
    parent.add(rig.holder);
    report[slot] = { url, state: '已加载', clips: rig.clips, bindHeight: +rig.bindHeight.toFixed(3), scale: +rig.scale.toFixed(3), plant: +rig.plant.toFixed(3), sink: rig.sink, feet: rig.feet };
    report[slot].feet = {};
    // feet were stored on the object returned inside loadBound as local; attach below
    if (slot === 'neil') neilRig = rig; else sniperRig = rig;
    return rig;
  }
  return {
    report,
    urls: { neil: NIEL_URL, sniper: SNIPER_URL },
    loadNeil: () => swap('neil', NIEL_URL, neil).then((rig) => { report.neil.feet = rig.feet; return rig; }).catch((e) => { report.neil = { url: NIEL_URL, state: '失败', error: String(e?.message || e) }; throw e; }),
    loadSniper: () => swap('sniper', SNIPER_URL, sniper).then((rig) => { report.sniper.feet = rig.feet; const sit = rig.actions.sit; if (sit && !forced) { poseClip(rig, 'sit', 1); } return rig; }).catch((e) => { report.sniper = { url: SNIPER_URL, state: '失败', error: String(e?.message || e) }; throw e; }),
    rig: (slot) => (slot === 'sniper' ? sniperRig : neilRig),
    focus(slot, clip, ratio = 0.45) {
      forced = { slot, clip, ratio };
      const rig = slot === 'sniper' ? sniperRig : neilRig;
      if (!rig) return null;
      poseClip(rig, clip, ratio);
      pin(rig);
      rig.holder.updateMatrixWorld(true);
      return { clip, feet: rig.feet?.[clip], clips: rig.clips };
    },
    update(dt, pose) {
      phase += dt;
      const place = (obj, p, face = Math.PI) => { if (!p) return; obj.position.set(p.x, p.y || 0, p.z); obj.rotation.y = face; };
      place(kezi, pose.kezi, Math.PI / 2);
      place(aw, pose.aw, Math.PI);
      if (neilRig) {
        neil.visible = false;
        neilRig.holder.position.set(pose.neil.x, pose.neil.y || 0, pose.neil.z);
        neilRig.holder.rotation.y = holderYaw(Math.PI);
        if (!(forced && forced.slot === 'neil')) {
          const name = pose.neil.mode === 'idle' ? 'idle' : (phase % 16 < 6 ? 'basketball_shot' : phase % 16 < 11 ? 'crossover_dribble' : 'walk');
          if (neilRig.actions[name] && neilRig.cur !== name) poseClip(neilRig, name, 0);
          neilRig.mixer.update(dt);
          pin(neilRig);
        }
        ball.visible = false;
      } else {
        place(neil, pose.neil, Math.PI);
        ball.position.set(neil.position.x + 0.28, 1.05, neil.position.z + 0.15);
      }
      if (sniperRig) {
        sniper.visible = false;
        sniperRig.holder.position.set(pose.sniper.x, pose.sniper.y || 0, pose.sniper.z);
        sniperRig.holder.rotation.y = holderYaw(Math.PI / 2);
        if (!(forced && forced.slot === 'sniper')) {
          if (sniperRig.cur !== 'sit' && sniperRig.actions.sit) poseClip(sniperRig, 'sit', 1);
          sniperRig.mixer.update(dt);
          pin(sniperRig);
        }
      } else place(sniper, pose.sniper, Math.PI / 2);
    },
  };
}
