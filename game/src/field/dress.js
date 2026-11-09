// 免费 Polyfork 低模（GLB，CC BY 4.0）。网关、屋面、计分塔仍用程序建模。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { BACKGROUND_CREW, SPEAKER_GROUPS } from './layout.js';

const BASE = (import.meta.env.BASE_URL || './') + 'field/polyfork/';
const FILES = {
  oak: 'broadleaf-oak-997c22.glb',
  maple: 'maple-tree-65fa12.glb',
  bush: 'round-bush-cd2ac0.glb',
  pine: 'young-pine-0d7695.glb',
  mast: 'floodlight-mast-4482be.glb',
  goal: 'match-goal-a98b60.glb',
  ball: 'match-ball-0e675d.glb',
  horn: 'pa-horn-post-212ec8.glb',
  bench: 'substitutes-bench-ea0ef7.glb',
  flag: 'corner-flag-0b43b0.glb',
  bin: 'ground-litter-bin-aaaba0.glb',
  cone: 'marker-cone-set-8fab80.glb',
  blocks: 'starting-blocks-9d8848.glb',
  board: 'tactics-board-21cfd2.glb',
  crate: 'water-bottle-crate-78c8db.glb',
  booth: 'ticket-booth-d127f8.glb',
  groundskeeper: 'groundskeeper-71be56.glb',
  manager: 'touchline-manager-13a94b.glb',
  player: 'outfield-player-2b742a.glb',
};

// 套件是顶点色。运行时把看台模块偏到参考图的薄荷绿 / 浅紫混凝土，不改磁盘上的原文件。
function retint(root, mode) {
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.color || seen.has(o.geometry)) return;
    seen.add(o.geometry);
    const col = o.geometry.attributes.color;
    for (let i = 0; i < col.count; i++) {
      const r0 = col.getX(i), g0 = col.getY(i), b0 = col.getZ(i);
      const l = (r0 + g0 + b0) / 3;
      let r = r0, g = g0, b = b0;
      if (mode === 'stand') {
        if (g0 > r0 + 0.03 && g0 >= b0) { r = 0.40 + l * 0.18; g = 0.56 + l * 0.14; b = 0.44 + l * 0.1; }
        else if (r0 > g0 + 0.05 && r0 > b0) { r = 0.58 + l * 0.12; g = 0.40 + l * 0.1; b = 0.46 + l * 0.1; }
        else { r = 0.70 + l * 0.16; g = 0.68 + l * 0.14; b = 0.78 + l * 0.12; }
      } else if (mode === 'muted') {
        r = r0 * 0.42 + l * 0.28 + 0.16;
        g = g0 * 0.36 + l * 0.26 + 0.16;
        b = b0 * 0.3 + l * 0.24 + 0.2;
      }
      col.setXYZ(i, Math.min(1, r), Math.min(1, g), Math.min(1, b));
    }
    col.needsUpdate = true;
  });
}

function soften(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = [].concat(o.material);
    for (const m of mats) {
      if (!m?.color) continue;
      m.color.multiplyScalar(0.9);
      if ('roughness' in m) m.roughness = Math.max(0.48, m.roughness ?? 0.6);
      if ('metalness' in m) m.metalness = Math.min(0.45, m.metalness ?? 0);
    }
  });
}

const TREES = [
  ['oak', -18, 118, 1.45, 0.4], ['maple', 16, 120, 1.5, 1.1], ['oak', -48, 116, 1.4, 0.2], ['maple', 52, 114, 1.45, 2],
  ['oak', -96, 100, 1.5, 0.6], ['maple', 100, 96, 1.4, 0.3], ['pine', -102, 60, 1.8, 1], ['oak', 102, 48, 1.45, 0.8],
  ['maple', -102, 12, 1.5, 1.4], ['oak', 100, -8, 1.4, 0.5], ['maple', -100, -36, 1.45, 2.1], ['oak', 98, -48, 1.5, 0.7],
  ['pine', -90, -90, 1.7, 0.4], ['maple', 92, -96, 1.4, 1.2], ['oak', -40, -122, 1.4, 0.9], ['maple', 28, -124, 1.45, 1.6],
  ['oak', -8, -120, 1.35, 0.2], ['pine', 64, -110, 1.6, 0.5], ['oak', -70, 108, 1.4, 1.3], ['maple', 78, 108, 1.4, 0.6],
];
const BUSHES = [
  [-24, 122], [20, 121], [-70, 118], [74, 116], [-100, 40], [104, 36],
  [-104, -10], [106, -16], [-90, -100], [92, -104], [-12, -128], [14, -126],
  [-20, -108], [18, -109],
];

export function dress(parent) {
  const loader = new GLTFLoader();
  const missing = [];
  const load = (key) => loader.loadAsync(BASE + FILES[key]).then((gltf) => {
    const root = gltf.scene;
    soften(root);
    return root;
  }).catch((err) => {
    missing.push(FILES[key]);
    console.warn('[field] 道具未载入', FILES[key], err?.message || err);
    return null;
  });

  return Promise.all(Object.keys(FILES).map((key) => load(key).then((root) => [key, root]))).then((pairs) => {
    const src = Object.fromEntries(pairs);
    if (src.booth) retint(src.booth, 'stand');
    for (const key of ['groundskeeper', 'manager', 'player']) if (src[key]) retint(src[key], 'muted');
    const put = (key, x, y, z, yaw = 0, s = 1) => {
      const srcRoot = src[key];
      if (!srcRoot) return null;
      const o = srcRoot.clone(true);
      o.position.set(x, y, z);
      o.rotation.y = yaw;
      o.scale.setScalar(s);
      o.name = key;
      parent.add(o);
      return o;
    };

    for (const [key, x, z, s, yaw] of TREES) put(key, x, 0, z, yaw, s);
    for (const [x, z] of BUSHES) put('bush', x, 0, z, 0, 1.7);

    const masts = [[-54, 88], [54, 88], [-54, -88], [54, -88]];
    for (const [x, z] of masts) put('mast', x, 0, z, Math.atan2(-x, -z), 1);
    if (src.mast) parent.getObjectByName('lamp-fallback')?.removeFromParent();

    if (src.goal) {
      put('goal', 0, 0, -53.15, 0, 1);
      put('goal', 0, 0, 53.15, Math.PI, 1);
      parent.getObjectByName('goal-fallback')?.removeFromParent();
    }
    put('ball', 7.2, 0.02, 9.4, 0.4, 1);

    for (const list of Object.values(SPEAKER_GROUPS)) {
      for (const p of list) {
        const face = p.x < -20 ? Math.PI / 2 : p.x > 20 ? -Math.PI / 2 : 0;
        put('horn', p.x, p.y || 0, p.z, face, p.y > 2 ? 0.52 : 0.62);
      }
    }

    put('bench', -42.5, 0, 28, Math.PI / 2, 1);
    put('bench', -42.5, 0, -24, Math.PI / 2, 1);
    put('bench', -15.5, 0, 103.2, 0.3, 1);
    put('bench', 18, 0, -30, Math.PI / 2, 1);

    for (const [x, z] of [[-33.2, -51.5], [33.2, -51.5], [-33.2, 51.5], [33.2, 51.5]]) put('flag', x, 0, z, 0, 1);
    put('bin', 6.4, 0, 107.2, 0.2, 1.15);
    put('bin', -48.5, 0, 42, 1, 1.1);
    put('cone', 16.2, 0, 79.5, 0.6, 1);
    put('blocks', 24.2, 0, 79.2, 0, 1);
    put('board', 29.2, -3.2, -82.4, -0.4, 1.15);
    put('crate', -10.4, 1.02, 108.15, 0.8, 1.2);

    // 运动场套件的看台模块按参考图重排：西侧长向、东侧矮台阶，不使用套件自带的整场布局。
    // 座椅、屋顶分段、山墙、东侧台阶和篮球场围网都试过。
    // 座椅模块立起来变成一排柱子，围网模块变成挡在球场上的广告板，所以场景里仍用程序化看台、弧顶和铁栅。
    if (src.booth) put('booth', -9.6, 0.08, 107.6, Math.PI, 1.7);

    // 看台保持空的。场务只在入口和场边，骨骼用 SkeletonUtils，避免克隆后散架。
    const crew = new THREE.Group(); crew.name = 'background-crew';
    const walkers = [];
    for (const spec of BACKGROUND_CREW) {
      const srcRoot = src[spec.file];
      if (!srcRoot) continue;
      const person = cloneSkeleton(srcRoot);
      person.position.set(spec.x, 0, spec.z);
      person.rotation.y = spec.yaw || 0;
      person.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      const left = person.getObjectByName('LeftArm');
      const right = person.getObjectByName('RightArm');
      if (left) left.rotation.z = -1.25;
      if (right) right.rotation.z = 1.25;
      person.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.update(); });
      person.userData.crew = spec.id;
      crew.add(person);
      if (spec.x2 != null) walkers.push({ obj: person, spec, phase: walkers.length * 1.7 });
    }
    parent.add(crew);
    const report = {
      missing,
      placed: Object.keys(FILES).filter((k) => src[k]).length,
      crew: BACKGROUND_CREW.map((p) => p.id),
      standsEmpty: true,
      tick(dt) {
        const t = (report._t = (report._t || 0) + dt);
        for (const w of walkers) {
          const u = Math.sin(t * 0.28 + w.phase) * 0.5 + 0.5;
          const x = w.spec.x + (w.spec.x2 - w.spec.x) * u;
          const z = w.spec.z + (w.spec.z2 - w.spec.z) * u;
          const dir = Math.cos(t * 0.28 + w.phase) >= 0 ? 1 : -1;
          w.obj.position.set(x, Math.sin(t * 2.2 + w.phase) * 0.025, z);
          w.obj.rotation.y = Math.atan2((w.spec.x2 - w.spec.x) * dir, (w.spec.z2 - w.spec.z) * dir);
        }
        crew.children.forEach((child, i) => {
          if (walkers.some((w) => w.obj === child)) return;
          child.position.y = Math.sin(t * 1.4 + i) * 0.02;
        });
      },
    };
    parent.userData.dress = report;
    return report;
  });
}

export const PROP_FILES = FILES;
