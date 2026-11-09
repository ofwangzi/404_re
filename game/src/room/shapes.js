import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// S3 造型工具：圆角体块、噪声扰动石头、圆角多边形挤出、管线

// ---- 3D 值噪声（确定性） ----
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const sm = (t) => t * t * (3 - 2 * t);
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = sm(x - xi), yf = sm(y - yi), zf = sm(z - zi);
  const L = THREE.MathUtils.lerp;
  const c = (a, b, d) => hash(xi + a, yi + b, zi + d);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), xf), L(c(0, 1, 0), c(1, 1, 0), xf), yf),
    L(L(c(0, 0, 1), c(1, 0, 1), xf), L(c(0, 1, 1), c(1, 1, 1), xf), yf), zf);
}
export const fbm = (x, y, z) => noise3(x, y, z) * 0.6 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.3 + noise3(x * 4.3, y * 4.3, z * 4.3) * 0.1;

// 合并顶点 + 平滑法线（去掉 uv，S4 用三平面/盒投影贴图）
export function smooth(geo) {
  geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
  const m = mergeVertices(geo, 1e-4); m.computeVertexNormals(); return m;
}

// 沿“离中心方向”做噪声凹凸：同一位置的顶点位移相同，不会裂缝
export function displace(geo, amp, freq = 1.5, seed = 0, center = null) {
  geo.computeBoundingBox();
  const c = center || geo.boundingBox.getCenter(new THREE.Vector3());
  const p = geo.attributes.position, v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    d.copy(v).sub(c); const len = d.length() || 1; d.divideScalar(len);
    const n = fbm(v.x * freq + seed, v.y * freq + seed * 0.7, v.z * freq - seed) - 0.5;
    v.addScaledVector(d, n * amp);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function mesh(geo, m, x = 0, y = 0, z = 0, cast = true) {
  const o = new THREE.Mesh(geo, m); o.position.set(x, y, z);
  o.castShadow = cast; o.receiveShadow = true; return o;
}

// 圆角盒
export function rbox(w, h, d, m, x = 0, y = 0, z = 0, r = null, seg = 3) {
  const rr = Math.min(r ?? Math.min(w, h, d) * 0.15, Math.min(w, h, d) * 0.49);
  return mesh(new RoundedBoxGeometry(w, h, d, seg, rr), m, x, y, z);
}

// 石块：圆角盒 + 噪声凹凸
export function stone(w, h, d, m, x = 0, y = 0, z = 0, amp = 0.12, seed = 0, rf = 0.22) {
  const rr = Math.min(w, h, d) * rf;
  let geo = smooth(new RoundedBoxGeometry(w, h, d, 4, rr));
  displace(geo, amp, 1.3, seed);
  return mesh(geo, m, x, y, z);
}

// 碎石
export function rubble(size, m, x, y, z, seed = 0) {
  const geo = smooth(new THREE.IcosahedronGeometry(size, 2));
  geo.scale(1, 0.6 + (seed % 1) * 0.3, 1);
  displace(geo, size * 0.7, 2.2 / size * 0.3, seed * 10);
  const o = mesh(geo, m, x, y, z); o.rotation.set(seed * 3.1, seed * 7.7, seed * 1.3); return o;
}

// 圆角多边形 Shape（点为 Vector2，逆时针）
export function roundedPoly(pts, r) {
  const s = new THREE.Shape(), n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const a = p0.clone().sub(p1), b = p2.clone().sub(p1);
    const ra = Math.min(r, a.length() * 0.45), rb = Math.min(r, b.length() * 0.45);
    const q0 = p1.clone().add(a.normalize().multiplyScalar(ra)), q1 = p1.clone().add(b.normalize().multiplyScalar(rb));
    if (i === 0) s.moveTo(q0.x, q0.y); else s.lineTo(q0.x, q0.y);
    s.quadraticCurveTo(p1.x, p1.y, q1.x, q1.y);
  }
  s.closePath(); return s;
}
export function roundedRect(w, h, r, cx = 0, cy = 0) {
  return roundedPoly([new THREE.Vector2(cx - w / 2, cy - h / 2), new THREE.Vector2(cx + w / 2, cy - h / 2), new THREE.Vector2(cx + w / 2, cy + h / 2), new THREE.Vector2(cx - w / 2, cy + h / 2)], r);
}
export function extrude(shape, depth, bevel = 0.05, m, smoothIt = true) {
  let geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 8 });
  if (smoothIt) geo = smooth(geo);
  return new THREE.Mesh(geo, m);
}
// 中空圆角框（窗框/门框）：外 w×h，边宽 t
export function frame(w, h, t, depth, rOut, m, bevel = 0.06) {
  const s = roundedRect(w, h, rOut);
  s.holes.push(new THREE.Path(roundedRect(w - 2 * t, h - 2 * t, Math.max(0.02, rOut - t * 0.6)).getPoints(12)));
  const o = extrude(s, depth, bevel, m); o.geometry.translate(0, 0, -depth / 2); o.castShadow = o.receiveShadow = true; return o;
}

// 下垂管线
export function tube(a, b, sag, radius, m, seg = 64) {
  const mid = a.clone().lerp(b, 0.5); mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  return mesh(new THREE.TubeGeometry(curve, seg, radius, 12, false), m);
}
export function tubePts(pts, radius, m, seg = 64) {
  return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, radius, 12, false), m);
}
export const cyl = (rt, rb, h, m, x = 0, y = 0, z = 0, seg = 32) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m, x, y, z);
export const sphere = (r, m, x = 0, y = 0, z = 0) => mesh(new THREE.SphereGeometry(r, 32, 20), m, x, y, z);
export const torus = (R, r, m, x = 0, y = 0, z = 0) => { const o = mesh(new THREE.TorusGeometry(R, r, 16, 64), m, x, y, z); o.rotation.x = Math.PI / 2; return o; };

// 浏览器窗口牌：石框 + 内凹面 + 顶栏 + 三个圆点
export function browserWindow(w, h, d, mFrame, mInner, mBar, dots, opt = {}) {
  const g = new THREE.Group();
  const bar = Math.min(0.32 * h, 0.45);
  g.add(rbox(w, h, d, mFrame, 0, 0, 0, Math.min(w, h) * 0.1, 4));
  if (opt.strip) { // S4：贴图顶栏条嵌进石块，正面只高出 1cm（圆点由顶栏条自带的半球做）
    const st = opt.strip(w - 0.3, bar * 0.8); st.position.set(0, h / 2 - bar / 2 - 0.1, d / 2 + 0.01 - 0.015); g.add(st);
  } else g.add(rbox(w - 0.22, bar, d + 0.04, mBar, 0, h / 2 - bar / 2 - 0.1, 0, bar * 0.3, 3));
  const ih = h - bar - 0.35;
  const inner = rbox(w - 0.36, ih, 0.06, mInner, 0, -bar / 2 + 0.02 - 0.05, d / 2 - 0.02, 0.025, 2); g.add(inner);
  g.add(frameOn(w - 0.3, ih + 0.08, 0.07, 0.08, mBar, 0, -bar / 2 - 0.03, d / 2 + 0.01));
  if (!opt.strip) dots.forEach((dm, i) => g.add(sphere(bar * 0.17, dm, -w / 2 + 0.3 + i * bar * 0.48, h / 2 - bar / 2 - 0.1, d / 2 + 0.03)));
  if (opt.glyph) g.add(opt.glyph);
  return g;
}
function frameOn(w, h, t, depth, m, x, y, z) { const f = frame(w, h, t, depth, 0.06, m, 0.015); f.position.set(x, y, z); return f; }

// 平面多边形裁剪（Sutherland–Hodgman，保留 n·p <= c 一侧）
export function clipPoly(poly, n, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = n.dot(a) - c, db = n.dot(b) - c;
    if (da <= 0) out.push(a);
    if ((da <= 0) !== (db <= 0)) out.push(a.clone().lerp(b, da / (da - db)));
  }
  return out;
}
