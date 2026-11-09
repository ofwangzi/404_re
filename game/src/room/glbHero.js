import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BODY_MODEL, PARTS } from '../sys/appearanceData.js';
import { restoreHex } from '../sys/appearance.js';

// 正式角色模型（美术/角色模型/说明.md §8）：base_body.glb（rig_chibi_v1，20 根骨骼，_L 在 +X）+ 组件 glb（按骨骼名重绑到 base 骨架）。
// 只加载一次；每个英雄用 SkeletonUtils.clone 出一份自己的骨架和动画。
const BASE = import.meta.env.BASE_URL || './';
const url = (p) => BASE + p;
const loader = new GLTFLoader();
const texCache = new Map();
// mask：fetch + createImageBitmap（和 GLTFLoader 同路子）；flipY=false、NoColorSpace（§6）
const loadMask = (u) => { if (!texCache.has(u)) texCache.set(u, fetch(u).then((r) => r.blob()).then((b) => createImageBitmap(b, { imageOrientation: 'none', colorSpaceConversion: 'none' })).then((bm) => { const t = new THREE.Texture(bm); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; }).catch((e) => { console.warn('[glb] mask 加载失败', u, e?.message); return null; })); return texCache.get(u); };
export const ATTACH_NAMES = ['head_top', 'face', 'neck_acc', 'back', 'side_L'];
let assets = null;

// 预加载 base + 所有带 model 的组件 + 它们的 mask（mask 路径写在材质 extras 里，相对 glb 所在目录）
export function loadGlbAssets() {
  return (assets ??= (async () => {
    const load = async (p) => { try { return await loader.loadAsync(url(p)); } catch (e) { console.warn('[glb] 加载失败', p, e?.message); return null; } };
    const dbg = new URLSearchParams(location.search).has('glblog'); if (dbg) console.log('[glb] load base');
    const base = await load(BODY_MODEL); if (!base) return null; if (dbg) console.log('[glb] base ok');
    const parts = {};
    const files = [...new Set(PARTS.flatMap((p) => [p.model, p.modelCapfit]).filter(Boolean).flatMap((f) => (f.includes('{side}') ? ['L', 'R'].map((x) => f.replace('{side}', x)) : [f])))];
    await Promise.all(files.map(async (f) => { const g = await load(f); if (g) parts[f] = g; }));
    const masks = [];
    const prep = (g, p) => g.scene.traverse((o) => { if (o.isMesh && o.material?.userData?.mask && !o.material.userData.maskTex) { const dir = p.slice(0, p.lastIndexOf('/') + 1); masks.push(loadMask(new URL(o.material.userData.mask, new URL(url(dir), location.href)).href).then((t) => { o.material.userData.maskTex = t; })); } });
    prep(base, BODY_MODEL); for (const [f, g] of Object.entries(parts)) prep(g, f);
    if (dbg) console.log('[glb] parts ok, masks', masks.length);
    await Promise.all(masks);
    // 身高：按光头身体（body_head 顶）算，不用包围盒（兜帽会把包围盒撑到 ~1.75m）
    let headTop = 0, headMin = 1e9, headR = 0;
    base.scene.updateMatrixWorld(true);
    base.scene.traverse((o) => { if (o.isSkinnedMesh && o.name === 'body_head') { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); headTop = b.max.y; headMin = b.min.y; headR = (b.max.z - b.min.z) / 2; } });
    const height = headTop || base.scene.children[0]?.userData?.height || 1.66;
    console.log('[glb] base_body 身高', height.toFixed(3), '组件', Object.keys(parts).length);
    return { base, parts, height, head: { y: (headTop + headMin) / 2, r: headR || 0.3 } };
  })());
}

// 组件对应的 glb 文件（鞋按左右、发型按压帽版）
export const partFile = (part, slotId, capfit) => !part?.model ? null : slotId === 'hair' && capfit && part.modelCapfit ? part.modelCapfit : part.model.replace('{side}', slotId === 'shoe_L' ? 'L' : 'R');

// 主色 / mask / sheen（§6）：mix(主色, 第二色, R) → mix(·, 图案色, G) → *= mix(0.6, 1, B)
export function dress(mat, color, second = '#E8E3D6', pattern = '#2E2A33') {
  mat.color.set(restoreHex(color));
  if (mat.isMeshPhysicalMaterial && mat.sheen > 0) mat.sheenColor.set(restoreHex(color)).lerp(new THREE.Color('#FFFFFF'), 0.35).multiplyScalar(0.55); // 换色要重算 sheenColor
  const mask = mat.userData.maskTex; if (!mask) return mat;
  const uni = { uMask: { value: mask }, uSecond: { value: new THREE.Color(restoreHex(second)) }, uPattern: { value: new THREE.Color(restoreHex(pattern)) } };
  mat.defines = { ...(mat.defines || {}), USE_UV: '' };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMask; uniform vec3 uSecond, uPattern;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 mk = texture2D(uMask, vUv).rgb; diffuseColor.rgb = mix(diffuseColor.rgb, uSecond, mk.r); diffuseColor.rgb = mix(diffuseColor.rgb, uPattern, mk.g); diffuseColor.rgb *= mix(0.6, 1.0, mk.b); }');
  };
  mat.customProgramCacheKey = () => 'char-mask-' + (mat.isMeshPhysicalMaterial ? 'p' : 's'); mat.needsUpdate = true;
  return mat;
}

// 一份英雄实例：克隆的场景、骨骼、挂点、动画
export function instance(A) {
  const root = SkeletonUtils.clone(A.base.scene), bones = {}, meshes = {}, attach = {};
  root.traverse((o) => { if (o.isBone) bones[o.name] = o; if (o.isSkinnedMesh) { meshes[o.name] = o; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; } if (ATTACH_NAMES.includes(o.name)) attach[o.name] = o; });
  const mixer = new THREE.AnimationMixer(root), actions = {};
  for (const c of A.base.animations) actions[c.name] = mixer.clipAction(c);
  if (actions.jump) { actions.jump.setLoop(THREE.LoopOnce, 1); actions.jump.clampWhenFinished = true; }
  return { root, bones, meshes, attach, mixer, actions, cur: null };
}

// 组件 glb：按骨骼名重绑；根节点 userData.hides 里的身体分区隐藏；兜帽按 variant 选
export function addPartGlb(inst, gltf, { color, second, hoodUp }) {
  const meta = gltf.scene.children[0]?.userData || {}, out = [];
  for (const h of meta.hides || []) if (inst.meshes[h]) inst.meshes[h].visible = false;
  const list = []; gltf.scene.traverse((o) => { if (o.isMesh) list.push(o); });
  for (const o of list) {
    const v = o.userData?.variant; if ((v === 'hoodUp' && !hoodUp) || (v === 'hoodDown' && hoodUp)) continue;
    const m = o.clone(); m.material = o.material.clone(); m.material.userData = { ...o.material.userData };
    dress(m.material, color, second || o.material.userData?.second || '#E8E3D6');
    if (m.isSkinnedMesh) { m.bind(new THREE.Skeleton(o.skeleton.bones.map((b) => inst.bones[b.name]), o.skeleton.boneInverses), o.bindMatrix); inst.root.add(m); }
    m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.variant = v; out.push(m);
  }
  return out;
}

// 动画状态：idle / walk / run / jump（原地动画，跳跃高度交给物理）
export function drive(inst, dt, { speed = 0, air = false, jumpStart = false }) {
  const want = air ? 'jump' : speed > 4.2 ? 'run' : speed > 0.2 ? 'walk' : 'idle';
  const a = inst.actions[want];
  if (a && (want !== inst.cur || (jumpStart && want === 'jump'))) {
    const prev = inst.actions[inst.cur];
    a.reset(); a.enabled = true; a.setEffectiveWeight(1); a.play();
    if (prev && prev !== a) prev.crossFadeTo(a, want === 'jump' ? 0.08 : 0.2, false);
    inst.cur = want;
  }
  if (want === 'walk' && a) a.timeScale = THREE.MathUtils.clamp(speed / 2.6, 0.7, 1.6);
  inst.mixer.update(dt);
}
