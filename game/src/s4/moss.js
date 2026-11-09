import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { tex, pal } from './materials.js';

// S4 · 第 10 节苔藓（二轮修订）：
//  - 墙顶团块：每段墙顶 1–2 块（DecalGeometry 按法线投影），整体提亮 30%；内立面靠顶 1–2 块往下垂
//  - 墙脚 / 石块底部：小团块（墙脚立面 + 墙脚前的石板）
//  - 地缝：只在平台外圈和墙脚附近，断续成簇的小团（短地缝条 + 噪声断开 + 两侧小团块）
//  - 垂藤：从墙顶苔藓团里长出来，绿褐色茎 #4E5A45、微弯，叶子用苔藓色
// 石头材质里的“朝上 × 遮罩”混合在 materials.js（weather 的 moss 选项）。
const MOSS = '#667462';
const BRIGHT = 1.3; // 二轮：团块提亮 30%

function mossMat(name, o = {}) {
  const { rep = null, ...rest } = o;
  const t = (f, srgb) => tex(`moss/${name}_${f}.png`, { srgb, ...(rep ? { wrap: true } : {}) });
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(1, 1, 1).multiplyScalar(BRIGHT),
    map: t('albedo', true), normalMap: t('normal', false), roughnessMap: t('roughness', false), roughness: 1, metalness: 0,
    normalScale: new THREE.Vector2(0.9, 0.9), alphaTest: 0.4, flatShading: false, side: THREE.FrontSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, ...rest,
  });
}
let PATCH = null;
const patchMats = () => (PATCH ||= [1, 2, 3, 4].map((i) => mossMat(`moss_patch_${i}`)));

const down = new THREE.Vector3(0, -1, 0);
const helper = new THREE.Object3D();
// 在 mesh 上 hit 点按法线投一块团块
function decalAt(out, mesh, point, nrm, size, idx, spin, depth = 0.6) {
  helper.position.copy(point); helper.lookAt(point.clone().add(nrm)); helper.updateMatrixWorld();
  const e = helper.rotation.clone(); e.z = spin;
  const geo = new DecalGeometry(mesh, point, e, new THREE.Vector3(size, size, depth));
  if (!geo.attributes.position || geo.attributes.position.count === 0) return null;
  const m = new THREE.Mesh(geo, patchMats()[idx]); m.receiveShadow = true; m.renderOrder = 1; out.add(m); return m;
}
const hitNormal = (h) => h.face.normal.clone().transformDirection(h.object.matrixWorld);

// 地缝：外圈 / 墙脚附近的缝，短条断续 + 两侧小团块
export function crackStrips(g, cells, slabs, opts) {
  const { rnd, count = 12, R, avoid = [] } = opts;
  const mat = mossMat('moss_crack_strip', { rep: true, alphaTest: 0.35, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.color.setScalar(BRIGHT);
  const brk = tex('moss/moss_blend_mask_1024.png', { wrap: true });
  mat.onBeforeCompile = (sh) => { // 用 blend 遮罩（mip 偏移成团）把规则的锯齿条打碎成一簇一簇
    sh.uniforms.uBrk = { value: brk };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uBrk;')
      .replace('#include <alphatest_fragment>', 'diffuseColor.a *= smoothstep(0.22, 0.42, texture2D(uBrk, vMapUv * vec2(0.45, 0.12) + vec2(0.0, 0.3), 2.0).r * 1.2);\n#include <alphatest_fragment>');
  };
  mat.customProgramCacheKey = () => 'mossCrackBrk';
  const ray = new THREE.Raycaster(); ray.far = 3;
  const edges = [];
  cells.forEach((poly) => {
    if (!poly || poly.length < 3) return;
    const c = poly.reduce((a, p) => a.add(p.clone()), new THREE.Vector2()).multiplyScalar(1 / poly.length);
    poly.forEach((p, k) => {
      const q = poly[(k + 1) % poly.length], len = p.distanceTo(q), m = p.clone().add(q).multiplyScalar(0.5);
      if (len < 0.7 || m.length() > R - 1.3 || m.length() < R - 4.6) return; // 只要外圈 / 墙脚附近
      if (avoid.some(([x, z, r]) => Math.hypot(m.x - x, m.y - z) < r)) return;
      const n = new THREE.Vector2(-(q.y - p.y), q.x - p.x).normalize(); if (n.dot(m.clone().sub(c)) < 0) n.negate();
      if (edges.some((e) => e.m.distanceTo(m) < 0.6)) return;
      edges.push({ p, q, m, n, len });
    });
  });
  for (let i = edges.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [edges[i], edges[j]] = [edges[j], edges[i]]; }
  const out = new THREE.Group(); out.name = 'mossCracks';
  const strip = (ctr, dir, L) => {
    const W = 0.55 + rnd() * 0.2, segs = Math.max(3, Math.ceil(L / 0.1));
    const geo = new THREE.PlaneGeometry(L, W, segs, 6); geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.atan2(-dir.y, dir.x)); geo.translate(ctr.x, 0, ctr.y);
    const uv = geo.attributes.uv, uoff = rnd() * 4; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * L / 1.3 + uoff);
    const pos = geo.attributes.position, hs = [];
    for (let k = 0; k < pos.count; k++) { ray.set(new THREE.Vector3(pos.getX(k), 1.5, pos.getZ(k)), down); const h = ray.intersectObjects(slabs, false)[0]; hs.push(h ? h.point.y : -9); }
    const cols = segs + 1;
    for (let c = 0; c < cols; c++) {
      const ids = [0, 1, 2, 3, 4, 5, 6].map((r) => r * cols + c), top = Math.max(...ids.map((k) => hs[k]));
      ids.forEach((k) => { const y = hs[k] < top - 0.03 ? top : hs[k]; pos.setY(k, (top < -5 ? -0.06 : y) + 0.003); });
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.renderOrder = 1; out.add(m);
  };
  edges.slice(0, count).forEach((e) => {
    const dir = e.q.clone().sub(e.p).normalize(), gap = e.m.clone().add(e.n.clone().multiplyScalar(0.1)).sub(e.m).add(e.p);
    // 沿缝断续：若干段短条，中间留空
    let t = rnd() * 0.3;
    while (t < e.len - 0.25) {
      const L = 0.25 + rnd() * 0.4; if (t + L > e.len) break;
      if (rnd() < 0.75) strip(gap.clone().add(dir.clone().multiplyScalar(t + L / 2)), dir, L);
      // 缝两侧的小团块
      if (rnd() < 0.6) {
        const s = rnd() < 0.5 ? 1 : -1, pt = gap.clone().add(dir.clone().multiplyScalar(t + rnd() * L)).add(e.n.clone().multiplyScalar(s * (0.12 + rnd() * 0.08)));
        ray.set(new THREE.Vector3(pt.x, 1.5, pt.y), down); const h = ray.intersectObjects(slabs, false)[0];
        if (h && h.face) decalAt(out, h.object, h.point, hitNormal(h), 0.16 + rnd() * 0.22, Math.floor(rnd() * 3), rnd() * 6.28, 0.2);
      }
      t += L + 0.15 + rnd() * 0.45;
    }
  });
  g.add(out); return out;
}

// 墙顶团块：每段墙顶石块 1–2 块；另外 1–2 块投在内立面靠顶处往下垂（patch_4）
export function wallPatches(g, tops, opts) {
  const { rnd, hang = 2, center = new THREE.Vector3() } = opts;
  const ray = new THREE.Raycaster(), out = new THREE.Group(); out.name = 'mossPatches';
  let h = 0;
  tops.forEach((b, bi) => {
    const bb = new THREE.Box3().setFromObject(b), c = bb.getCenter(new THREE.Vector3());
    const n = 1 + (rnd() < 0.5 ? 1 : 0); let last = -1;
    for (let k = 0; k < n; k++) {
      const p = new THREE.Vector3(c.x + (rnd() - 0.5) * (bb.max.x - bb.min.x) * 0.55, bb.max.y + 1, c.z + (rnd() - 0.5) * (bb.max.z - bb.min.z) * 0.55);
      p.x += (center.x - c.x) * 0.05; p.z += (center.z - c.z) * 0.05; // 往内沿偏：墙顶边缘多一点
      ray.set(p, down); const hit = ray.intersectObject(b, false)[0]; if (!hit || !hit.face) continue;
      let idx; do { idx = Math.floor(rnd() * 3); } while (idx === last); last = idx; // 同一块墙不重复
      decalAt(out, b, hit.point, hitNormal(hit), 0.45 + rnd() * 0.6, idx, rnd() * Math.PI * 2, 0.3); // 投影深度压到 0.3：避免团块沿立面拉成竖条
    }
    if (h < hang && bi % 7 === 3 && b.position.y > 2.5) { // 往下垂
      const y = bb.max.y - 0.3, from = new THREE.Vector3(center.x, y, center.z);
      ray.set(from, new THREE.Vector3(c.x, y, c.z).sub(from).normalize()); const hit = ray.intersectObject(b, false)[0];
      if (hit && hit.face && decalAt(out, b, hit.point, hitNormal(hit), 0.95 + rnd() * 0.25, 3, Math.PI / 2 + (rnd() - 0.5) * 0.4, 0.3)) h++;
    }
  });
  g.add(out); return out;
}

// 墙脚 / 石块底部的小团块：墙脚石块内立面下沿 + 墙脚前的石板 + 指定石块（台阶边的落石等）底部
export function basePatches(g, bases, slabs, stones, opts) {
  const { rnd, R, center = new THREE.Vector3() } = opts;
  const ray = new THREE.Raycaster(), out = new THREE.Group(); out.name = 'mossBase';
  bases.forEach((b) => {
    if (rnd() < 0.45) return;
    const bb = new THREE.Box3().setFromObject(b), c = bb.getCenter(new THREE.Vector3());
    const y = bb.min.y + 0.08 + rnd() * 0.12, from = new THREE.Vector3(center.x, y, center.z);
    ray.set(from, new THREE.Vector3(c.x, y, c.z).sub(from).normalize()); const hit = ray.intersectObject(b, false)[0];
    if (hit && hit.face) decalAt(out, b, hit.point.clone().add(new THREE.Vector3(0, 0.05, 0)), hitNormal(hit), 0.25 + rnd() * 0.25, Math.floor(rnd() * 3), rnd() * 6.28, 0.15);
    // 墙脚前地面
    if (rnd() < 0.6) {
      const inward = new THREE.Vector3(-c.x, 0, -c.z).normalize(), d = R - 0.35 - rnd() * 0.5;
      const p = inward.clone().multiplyScalar(-d).add(new THREE.Vector3(-inward.z, 0, inward.x).multiplyScalar((rnd() - 0.5) * 0.8));
      ray.set(new THREE.Vector3(p.x, 1.5, p.z), down); const h = ray.intersectObjects(slabs, false)[0];
      if (h && h.face) decalAt(out, h.object, h.point, hitNormal(h), 0.22 + rnd() * 0.22, Math.floor(rnd() * 3), rnd() * 6.28, 0.3);
    }
  });
  stones.forEach((s) => { // 石块底部：从四周水平打到石块下沿
    const bb = new THREE.Box3().setFromObject(s), c = bb.getCenter(new THREE.Vector3());
    for (let k = 0; k < 2; k++) {
      const a = rnd() * Math.PI * 2, y = bb.min.y + Math.min(0.12, (bb.max.y - bb.min.y) * 0.25);
      const from = new THREE.Vector3(c.x + Math.cos(a) * 3, y, c.z + Math.sin(a) * 3);
      ray.set(from, new THREE.Vector3(c.x, y, c.z).sub(from).normalize()); const hit = ray.intersectObject(s, false)[0];
      if (hit && hit.face) decalAt(out, s, hit.point, hitNormal(hit), 0.2 + rnd() * 0.18, Math.floor(rnd() * 3), rnd() * 6.28, 0.15);
    }
  });
  g.add(out); return out;
}

// 垂藤：从墙顶苔藓团里长出来（锚点处先补一团），绿褐色微弯的茎 + 苔藓色小叶片
export function vines(g, anchors, opts) {
  const { rnd } = opts;
  const stemM = new THREE.MeshStandardMaterial({ color: '#4E5A45', roughness: 0.8, flatShading: false });
  const leafM = new THREE.MeshStandardMaterial({ color: new THREE.Color(MOSS).multiplyScalar(BRIGHT), roughness: 0.8, side: THREE.DoubleSide, flatShading: false });
  const leaf = new THREE.Shape(); leaf.moveTo(0, 0); leaf.bezierCurveTo(0.03, 0.012, 0.035, 0.05, 0, 0.075); leaf.bezierCurveTo(-0.035, 0.05, -0.03, 0.012, 0, 0);
  const lg = new THREE.ShapeGeometry(leaf, 4); { const p = lg.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, 0.012 * Math.sin((p.getY(i) / 0.075) * Math.PI)); lg.computeVertexNormals(); }
  const out = new THREE.Group(); out.name = 'vines';
  const all = [], ray = new THREE.Raycaster();
  anchors.forEach(({ p, inward, mesh }) => {
    // 锚点处的苔藓团（垂藤从团里长出）
    if (mesh) { ray.set(p.clone().add(inward.clone().multiplyScalar(-0.15)).add(new THREE.Vector3(0, 1, 0)), down); const h = ray.intersectObject(mesh, false)[0];
      if (h && h.face) decalAt(out, mesh, h.point, hitNormal(h), 0.55 + rnd() * 0.25, Math.floor(rnd() * 3), rnd() * 6.28, 0.3); }
    const strands = 2 + Math.floor(rnd() * 2);
    for (let s = 0; s < strands; s++) {
      const len = 0.6 + rnd() * 1.2, sideV = new THREE.Vector3(-inward.z, 0, inward.x), off = (rnd() - 0.5) * 0.4, ph = rnd() * 6.28, sw = 0.08 + rnd() * 0.1;
      const a = p.clone().add(sideV.clone().multiplyScalar(off));
      const pts = [a.clone().add(inward.clone().multiplyScalar(-0.18)).add(new THREE.Vector3(0, 0.02, 0)), a.clone().add(inward.clone().multiplyScalar(-0.04)).add(new THREE.Vector3(0, 0.03, 0)), a.clone().add(inward.clone().multiplyScalar(0.05)).add(new THREE.Vector3(0, -0.02, 0))];
      for (let k = 1; k <= 7; k++) {
        const t = k / 7; // 微弯：重力下垂的弧 + 侧向轻摆
        pts.push(a.clone().add(inward.clone().multiplyScalar(0.07 + 0.2 * Math.sin(t * 1.4) + 0.03 * Math.sin(t * 6 + ph))).add(sideV.clone().multiplyScalar(sw * Math.sin(t * 3.2 + ph) * t)).add(new THREE.Vector3(0, -len * t, 0)));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.01 + rnd() * 0.005, 6, false), stemM); m.castShadow = true; out.add(m);
      const nl = Math.floor(curve.getLength() / 0.045);
      for (let k = 2; k < nl; k++) all.push({ curve, t: k / nl, k, sc: 1.0 + rnd() * 0.7 * (1 - 0.4 * k / nl), tw: rnd() });
    }
  });
  const im = new THREE.InstancedMesh(lg, leafM, all.length), o = new THREE.Object3D();
  all.forEach((l, i) => {
    const p = l.curve.getPointAt(l.t), tg = l.curve.getTangentAt(l.t);
    o.position.copy(p); o.up.copy(tg.clone().negate()); o.lookAt(p.clone().add(new THREE.Vector3(Math.sin(l.k * 2.4), 0.2, Math.cos(l.k * 2.4))));
    o.rotateZ((l.k % 2 ? 1 : -1) * (0.9 + l.tw * 0.6)); o.rotateX(0.4); o.scale.setScalar(l.sc); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
  });
  im.castShadow = true; im.receiveShadow = true; out.add(im);
  g.add(out); return out;
}
