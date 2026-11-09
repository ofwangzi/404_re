import * as THREE from 'three';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import arrowSvg from '../assets/sign_arrow_glyph.svg?raw';
import { tex, layered, contactShadow } from './materials.js';
import { roundedRect, frame } from '../room/shapes.js';

// S4 标牌/便签/方块/顶栏条：凡有厚度、有凹凸的都做成几何体，贴图只负责颜色、细节凹凸、粗糙度、发光
const shadowed = (o) => { o.traverse((c) => { if (c.isMesh && !c.userData.decal) { c.castShadow = true; c.receiveShadow = true; } }); return o; };
const DOT_COLORS = ['#E86A6A', '#F2C14E', '#6FCF7A'];
const glaze = (hex) => { const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.22, emissive: hex, emissiveIntensity: 0.35 }); m.userData.bloom = true; return m; };
const DOTS = DOT_COLORS.map(glaze);

// ExtrudeGeometry 的正反两面 UV = 形状坐标，换成 0–1（贴图按整块板铺）
function planarUV(geo, w, h) {
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  uv.needsUpdate = true; return geo;
}

// ───── 箭头路牌：倒角牌板（厚 4cm）+ SVG 挤出箭头（真实凸出）+ 螺丝 + 立杆/固定座/接触阴影 ─────
export function arrowSign({ poleMat, metalMat }) {
  const g = new THREE.Group();
  const W = 1.04, H = 0.52, T = 0.04, Y = 1.62;
  // 牌面压成深藏蓝 #2B3170（贴图均值 ≈ #383D86，线性空间乘色）
  const plateMat = layered('sign/sign_arrow_plate', { normalScale: 1.2, color: new THREE.Color().setRGB(0.61, 0.66, 0.68) });
  const plate = new THREE.Mesh(new RoundedBoxGeometry(W, H, T, 3, 0.014), plateMat); plate.position.set(0, Y, 0); g.add(plate);
  // 背面加一层金属背板（侧面不出现贴图拉伸）
  const back = new THREE.Mesh(new RoundedBoxGeometry(W + 0.03, H + 0.03, 0.02, 2, 0.008), metalMat); back.position.set(0, Y, -T / 2 - 0.008); g.add(back);
  // 四角螺丝凸点
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.016, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), metalMat);
    s.rotation.x = Math.PI / 2; s.scale.y = 0.5; s.position.set(sx * (W / 2 - 0.04), Y + sy * (H / 2 - 0.04), T / 2); g.add(s);
  }
  // 箭头：sign_arrow_glyph.svg（viewBox 1024×512）→ Shape → 挤出 1.5cm + 倒角
  const data = new SVGLoader().parse(arrowSvg); const shapes = [];
  data.paths.forEach((p) => SVGLoader.createShapes(p).forEach((s) => shapes.push(s)));
  const ag = new THREE.ExtrudeGeometry(shapes, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.004, bevelSegments: 3, curveSegments: 4 }); // 总厚 3cm
  // SVG 的 y 朝下：同时翻转 y 和 z（= 绕 x 转 180°，面朝向不变），再把背面移到牌面上
  ag.scale(W / 1024, -H / 512, -1); ag.translate(-W / 2, H / 2, 0.024 + 0.003);
  // 发光 #DCE3FF：受光的乳白底色 + 自发光（倒角在侧光下仍有明暗）
  // 正面（ExtrudeGeometry 组 0 = 正反两面）发光核心；侧面+倒角（组 1）单独材质：受光的 #8899F3 + 弱自发光，不进 bloom → 斜看是亮芯暗边
  const am = new THREE.MeshStandardMaterial({ color: '#8899F3', roughness: 0.45, emissive: '#C9D2FF', emissiveIntensity: 0.2 }); am.userData.bloom = false; // 二轮：正面受光底色 #8899F3 + 自发光 #C9D2FF 0.2；进 bloom 仍过曝发白 → 箭头不进 bloom，只留牌前弱补光
  const sideM = new THREE.MeshStandardMaterial({ color: '#8899F3', roughness: 0.4, metalness: 0.1, emissive: '#8899F3', emissiveIntensity: 0.1 });
  const arrow = new THREE.Mesh(ag, [am, sideM]); arrow.position.set(0, Y, T / 2 + 0.001); g.add(arrow);
  // 牌面一圈细亮边
  const rimMat = new THREE.MeshStandardMaterial({ color: '#AEB6E8', roughness: 0.4, emissive: '#8899F3', emissiveIntensity: 0.18 });
  const rim = frame(W - 0.035, H - 0.035, 0.012, 0.004, 0.02, rimMat, 0.002); rim.position.set(0, Y, T / 2 + 0.002); g.add(rim);
  const al = new THREE.PointLight('#DCE3FF', 0.6, 2.4, 2); al.position.set(0, Y - 0.25, 0.7); g.add(al);
  // 立杆 + 抱箍 + 底部固定座
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, Y + 0.1, 24), poleMat); pole.position.set(0, (Y + 0.1) / 2, -0.07); g.add(pole);
  for (const y of [Y - 0.15, Y + 0.15]) { const c = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.012, 8, 24), metalMat); c.rotation.x = Math.PI / 2; c.position.set(0, y, -0.07); g.add(c); }
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.07, 32), poleMat); base.position.set(0, 0.035, -0.07); g.add(base);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 8), metalMat); b.position.set(Math.cos(a) * 0.13, 0.075, -0.07 + Math.sin(a) * 0.13); g.add(b); }
  const ao = contactShadow(0.32, 0.32, 0.6); ao.position.set(0, 0.012, -0.07); g.add(ao);
  return shadowed(g);
}

// ───── </> 方块：倒角立方体，每面中心往里凹 1cm（真实几何），凹槽里放发光层 ─────
export function codeCube(size = 1.3) {
  const g = new THREE.Group(), h = size / 2, r = 0.16, recess = 0.01, inner = 0.4 * size, wall = 0.02 * size;
  // 细分立方体 → 投到圆角盒上 → 每个面中心区域往里推 1cm（带 2cm 斜壁）；BoxGeometry 自带每面 0–1 UV
  const geo = new THREE.BoxGeometry(size, size, size, 56, 56, 56), p = geo.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(THREE.MathUtils.clamp(v.x, -h + r, h - r), THREE.MathUtils.clamp(v.y, -h + r, h - r), THREE.MathUtils.clamp(v.z, -h + r, h - r));
    const d = v.clone().sub(c); if (d.lengthSq() > 1e-10) v.copy(c).add(d.normalize().multiplyScalar(r));
    const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)], k = a.indexOf(Math.max(...a));
    const u1 = a[(k + 1) % 3], u2 = a[(k + 2) % 3], m = Math.max(u1, u2);
    const s = 1 - THREE.MathUtils.smoothstep(m, inner, inner + wall);
    if (s > 0) { const n = [0, 0, 0]; n[k] = Math.sign([v.x, v.y, v.z][k]); v.x -= n[0] * recess * s; v.y -= n[1] * recess * s; v.z -= n[2] * recess * s; }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const shell = new THREE.Mesh(geo, layered('sign/cube_code_face', { normalScale: 0.8 })); g.add(shell);
  // 发光层：每个凹槽里一块面片（比凹槽底面高 2mm）
  const em = new THREE.MeshBasicMaterial({ map: tex('sign/cube_code_face_emissive.png', { srgb: true }), color: new THREE.Color('#7FB8FF').multiplyScalar(1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  em.userData.bloom = true;
  const pg = new THREE.PlaneGeometry(size, size);
  const faces = [[0, 0, 0], [0, Math.PI / 2, 0], [0, Math.PI, 0], [0, -Math.PI / 2, 0], [-Math.PI / 2, 0, 0], [Math.PI / 2, 0, 0]];
  faces.forEach((e) => { const q = new THREE.Mesh(pg, em); q.rotation.set(...e); q.position.set(0, 0, h - recess + 0.002).applyEuler(q.rotation); q.renderOrder = 2; g.add(q); });
  // 方块里一盏弱点光，照亮周围地面
  g.add(new THREE.PointLight('#7FB8FF', 3, 4, 2));
  const ao = contactShadow(h * 1.5, h * 1.5, 0.65); ao.position.y = -h + 0.012; g.add(ao);
  shell.castShadow = shell.receiveShadow = true;
  return g;
}

// ───── 断图窗口牌：倒角板厚 5cm，圆角与贴图一致，斜靠 15°，底边陷进地缝；三个圆点真实凸出 5mm ─────
export function brokenCard({ edgeMat }) {
  const g = new THREE.Group();
  const W = 2.6, H = W * 0.75, T = 0.03, bv = 0.01, rr = 0.1;
  const geo = planarUV(new THREE.ExtrudeGeometry(roundedRect(W, H, rr), { depth: T, bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 3, curveSegments: 10 }), W, H);
  geo.translate(0, 0, -T / 2);
  geo.clearGroups(); geo.addGroup(0, Infinity, 0);
  const face = layered('sign/sign_broken_image', { normalScale: 1.4 });
  const board = new THREE.Mesh(geo, face); g.add(board);
  // 三个圆点：贴图上 u = 0.069/0.137/0.206、离上沿 0.074，直径 0.049W
  [0.069, 0.137, 0.206].forEach((u, i) => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.0245 * W, 24, 12), DOTS[i]); d.scale.z = 0.005 / (0.0245 * W) * 2;
    d.position.set((u - 0.5) * W, (0.5 - 0.074) * H, T / 2 + bv); g.add(d);
  });
  return { group: shadowed(g), W, H, T: T + 2 * bv };
}

// ───── 三角警示布条：20×16 段平面，上边两个扣眼挂在绳上，中间下垂 5cm，下缘起伏，轻微风摆 ─────
export function warningBanner(W, H) {
  const geo = new THREE.PlaneGeometry(W, H, 20, 16), p = geo.attributes.position, ue = 1 - 2 * 0.079;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), u = x / (W / 2), v = THREE.MathUtils.clamp((y + H / 2) / H, 0, 1); // v: 0 下 → 1 上
    const au = Math.abs(u);
    const sag = au < ue ? 0.065 * (1 - (u / ue) ** 2) : 0.012 * ((au - ue) / (1 - ue)) ** 2; // 扣眼之间下垂，外侧角稍微耷拉
    p.setY(i, y - sag * (0.35 + 0.65 * v));
    p.setZ(i, 0.015 * Math.sin(u * 7.0 + 1.3) * (1 - v) ** 1.5 + 0.025 * (1 - v) + 0.012 * (1 - u * u) * Math.sin(v * Math.PI));
  }
  geo.computeVertexNormals();
  const m = layered('sign/sign_warning_banner', { alphaTest: 0.5, side: THREE.DoubleSide, w: { wind: { amp: 0.01, period: 3.6 } } });
  const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = true;
  // 扣眼位置（布条局部坐标）
  const eyes = [-1, 1].map((s) => new THREE.Vector3(s * ue * W / 2, H / 2 - 0.087 * H, 0));
  return { mesh, eyes };
}

// ───── 便签：8×8 段平面，右下角外卷 1–2cm，上沿胶带区贴紧，离表面 2mm；旋转在模型上做 ─────
export function note(n, size = 0.26, rotZ = 0) {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(size, size, 8, 8), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / size + 0.5, v = p.getY(i) / size + 0.5;
    const curl = THREE.MathUtils.clamp((u - 0.5) / 0.5, 0, 1) * THREE.MathUtils.clamp((0.5 - v) / 0.5, 0, 1); // 右下角
    const tape = THREE.MathUtils.smoothstep(v, 0.86, 0.7) === 0 ? 0 : 1 - THREE.MathUtils.smoothstep(v, 0.7, 0.86); // 胶带区贴紧，往下渐渐离开
    p.setZ(i, 0.002 + tape * 0.002 * (1 - v) + 0.028 * Math.pow(curl, 1.5)); // 右下角卷起约 2.8cm
  }
  geo.computeVertexNormals();
  const m = layered(`sign/note_${n}`, { side: THREE.DoubleSide, normalScale: 1.0, w: { amount: 0.12 } });
  const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = false; g.add(mesh); // 掠射主光下自阴影会出条纹 → 只投不收
  // 接触阴影：便签下面一小块柔和暗斑（偏右下，跟卷角对应）
  const ao = contactShadow(size * 0.56, size * 0.56, 0.35); ao.rotation.set(0, 0, 0); ao.position.set(size * 0.04, -size * 0.05, 0.0006); g.add(ao);
  g.rotation.z = rotZ;
  return g;
}

// ───── 浏览器顶栏条：倒角长条厚 3cm，嵌进石块（正面高出 1cm）；三个圆点用半球做出来 ─────
export function titleStrip(w, h) {
  const ratio = w / h, rep = Math.min(1, ratio / 8); // 贴图 8:1，按高度铺，宽度不够时只取左段（圆点不变形）
  const m = layered('sign/browser_titlebar_strip', { texOpt: { repeat: [rep, 1] }, normalScale: 1.0, w: { amount: 0.12 } });
  const g = new THREE.Group();
  const bar = new THREE.Mesh(new RoundedBoxGeometry(w, h, 0.03, 2, 0.008), m); g.add(bar);
  const tw = rep < 1 ? 8 * h : w; // 贴图宽度对应的长度
  [0.064, 0.142, 0.22].forEach((u, i) => {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.2 * h, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), DOTS[i]);
    d.rotation.x = Math.PI / 2; d.scale.y = 0.45; d.position.set(-w / 2 + u * tw, 0, 0.015); g.add(d);
  });
  return shadowed(g); // 局部 z=0 是条中心，正面在 +0.015
}
