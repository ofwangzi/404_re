import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { COURT, HALF_STRAIGHT, PITCH, R_IN, R_OUT, TOWER } from './layout.js';
import { tex } from '../s4/materials.js';
import { dress } from './dress.js';

const MATERIALS = {};
function slot(id, color, rough = 0.78, metalness = 0.04) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness });
  m.name = id;
  m.userData.slot = id;
  MATERIALS[id] = m;
  return m;
}
const RB = (w, h, d, r = 0.35) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.02, h / 2 - 0.02, d / 2 - 0.02));

function stadiumPath(path, R, h) {
  path.moveTo(R, -h);
  path.absarc(0, -h, R, 0, Math.PI, true);
  path.lineTo(-R, h);
  path.absarc(0, h, R, Math.PI, 0, true);
}
function ring(inner, outer, y, material) {
  const shape = new THREE.Shape();
  stadiumPath(shape, outer, HALF_STRAIGHT);
  const hole = new THREE.Path();
  stadiumPath(hole, inner, HALF_STRAIGHT);
  shape.holes.push(hole);
  const geo = new THREE.ShapeGeometry(shape, 72);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}
function disc(R, y, material) {
  const shape = new THREE.Shape();
  stadiumPath(shape, R, HALF_STRAIGHT);
  const geo = new THREE.ShapeGeometry(shape, 64);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  return mesh;
}
function box(parent, w, h, d, x, y, z, material, r = 0.12, shadow = false) {
  const mesh = new THREE.Mesh(RB(w, h, d, r), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function flat(parent, w, d, x, y, z, material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), material);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
function plaque(parent, text, x, y, z, yaw = 0, w = 3.4, ink = '#f4f0e6', paper = '#2a3140') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = paper; ctx.fillRect(0, 0, 512, 160);
  ctx.fillStyle = ink; ctx.font = '600 54px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines = String(text).split('\n');
  lines.forEach((line, i) => ctx.fillText(line, 256, 80 + (i - (lines.length - 1) / 2) * 58));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.312), new THREE.MeshBasicMaterial({ map }));
  mesh.position.set(x, y, z); mesh.rotation.y = yaw; parent.add(mesh); return mesh;
}
function ridgeRoof(parent, length, width, rise, x, y, z, material) {
  const run = width / 2;
  const span = Math.hypot(run, rise);
  const angle = Math.atan2(rise, run);
  for (const dir of [-1, 1]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, 0.32, span + 0.08), material);
    mesh.position.set(x, y + rise * 0.48, z + dir * run * 0.5);
    mesh.rotation.x = dir * angle;
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh);
  }
}
function archRoof(length, x0, x1, yBack, yPeak, yFront, peakT, thick, material) {
  const n = 22;
  const yAt = (t, k) => {
    const y = t < peakT
      ? yBack + (yPeak - yBack) * Math.sin((t / peakT) * Math.PI / 2)
      : yFront + (yPeak - yFront) * Math.cos(((t - peakT) / (1 - peakT)) * Math.PI / 2);
    return y + k;
  };
  const shape = new THREE.Shape();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    if (i === 0) shape.moveTo(x, yAt(t, thick)); else shape.lineTo(x, yAt(t, thick));
  }
  for (let i = n; i >= 0; i--) {
    const t = i / n;
    shape.lineTo(x0 + (x1 - x0) * t, yAt(t, 0));
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  geo.translate(0, 0, -length / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function fenceRun(parent, x0, z0, x1, z1, postMat, barMat) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1;
  const yaw = Math.atan2(dx, dz);
  const posts = Math.max(2, Math.round(len / 2.7));
  const bars = Math.max(2, Math.round(len / 0.2));
  const postGeo = new THREE.BoxGeometry(0.16, 1.86, 0.16);
  const barGeo = new THREE.BoxGeometry(0.035, 1.28, 0.035);
  const postMesh = new THREE.InstancedMesh(postGeo, postMat, posts + 1);
  const barMesh = new THREE.InstancedMesh(barGeo, barMat, bars + 1);
  const dummy = new THREE.Object3D();
  for (let i = 0; i <= posts; i++) {
    const t = i / posts;
    dummy.position.set(x0 + dx * t, 0.93, z0 + dz * t);
    dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
    postMesh.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i <= bars; i++) {
    const t = i / bars;
    dummy.position.set(x0 + dx * t, 0.78, z0 + dz * t);
    dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
    barMesh.setMatrixAt(i, dummy.matrix);
  }
  postMesh.castShadow = true; barMesh.castShadow = true;
  parent.add(postMesh, barMesh);
  for (const y of [0.48, 1.28]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, len), barMat);
    rail.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    rail.rotation.y = yaw;
    parent.add(rail);
  }
}
function gateLeaf(parent, side, barMat) {
  const leaf = new THREE.Group();
  leaf.position.set(side * 5.15, 0, 116.2);
  const dir = -side;
  for (let i = 0; i < 7; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.7, 0.05), barMat);
    bar.position.set(dir * (0.28 + i * 0.58), 1.7, 0);
    leaf.add(bar);
  }
  for (const y of [0.5, 1.7, 2.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.06, 0.05), barMat);
    rail.position.set(dir * 2.05, y, 0);
    leaf.add(rail);
  }
  leaf.rotation.y = side * 0.72;
  parent.add(leaf);
}
function target(parent, x, y, z, matRing, matPaper) {
  const board = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), matPaper);
  board.position.set(x, y, z); board.rotation.y = Math.PI / 2; parent.add(board);
  for (const r of [0.46, 0.28, 0.12]) {
    const ringM = new THREE.Mesh(new THREE.RingGeometry(r - 0.045, r, 20), matRing);
    ringM.position.set(x + 0.02, y, z); ringM.rotation.y = Math.PI / 2; parent.add(ringM);
  }
}

export function drawScore(ctx, score, blink) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = '#140c10'; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#5c2230'; ctx.lineWidth = 18; ctx.strokeRect(16, 16, w - 32, h - 32);
  ctx.fillStyle = '#ffb089'; ctx.font = '600 40px sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('HOME', w * 0.28, 78); ctx.fillText('AWAY', w * 0.72, 78);
  ctx.fillStyle = '#ff5a3c'; ctx.font = '700 108px sans-serif';
  ctx.fillText(String(score.home), w * 0.28, 188); ctx.fillText(String(score.away), w * 0.72, 188);
  ctx.fillStyle = '#ffb089'; ctx.font = '600 32px sans-serif'; ctx.fillText('TIME', w / 2, 250);
  const time = blink && score.time === '00:01' ? '00:01' : score.time;
  ctx.fillStyle = blink && score.time === '00:01' ? '#ffd2c4' : '#ff3b2e';
  ctx.font = '700 132px sans-serif'; ctx.fillText(time, w / 2, 372);
  if (score.sub) { ctx.fillStyle = '#f2ebe3'; ctx.font = '700 42px sans-serif'; ctx.fillText(score.sub, w / 2, 460); }
}
function boardTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  return { canvas: c, ctx: c.getContext('2d'), tex: map };
}
function paint(material, file, repeat, roughness, metalness) {
  material.map = tex('stadium/' + file, { srgb: true, wrap: true, repeat });
  material.color.set('#ffffff');
  material.roughness = roughness;
  material.metalness = metalness;
  material.needsUpdate = true;
}
function planarUv(mesh, mx, mz = mx) {
  const pos = mesh.geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { uv[i * 2] = pos.getX(i) / mx; uv[i * 2 + 1] = pos.getZ(i) / mz; }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function terminal(parent, text, x, y, z, yaw = 0) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#10161a'; ctx.fillRect(0, 0, 512, 320);
  ctx.fillStyle = '#9ddec4'; ctx.font = '600 28px sans-serif'; ctx.textAlign = 'left';
  text.split('\n').forEach((line, i) => ctx.fillText(line, 28, 48 + i * 36));
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.84), new THREE.MeshBasicMaterial({ map }));
  mesh.position.set(x, y, z); mesh.rotation.y = yaw; parent.add(mesh);
  return mesh;
}

export function buildField() {
  const g = new THREE.Group(); g.name = 'field';
  const ground = slot('ground', '#c9c5d6');
  ground.polygonOffset = true; ground.polygonOffsetFactor = 2; ground.polygonOffsetUnits = 2;
  const pitch = slot('pitch', '#8bad6a');
  const track = slot('track', '#c46a7a');
  const court = slot('court', '#c47a7e');
  const stand = slot('stand', '#c1bdce');
  const towerMat = slot('tower', '#c9c5d6');
  const roofMat = slot('roof', '#d5d0e2');
  roofMat.side = THREE.DoubleSide;
  const seat = slot('seat', '#7eae96');
  const seatAlt = slot('seat-alt', '#79a6a4');
  const metal = slot('metal', '#6e7386', 0.42, 0.62);
  const trim = slot('trim', '#9c94b5', 0.62, 0.04);
  const stone = slot('stone', '#e4e0ee', 0.7, 0.02);
  const glass = slot('glass', '#2c3548', 0.16, 0.12);
  glass.transparent = true; glass.opacity = 0.72;
  const line = slot('line', '#f7f4ee');
  line.polygonOffset = true; line.polygonOffsetFactor = -2; line.polygonOffsetUnits = -2;
  const paper = slot('paper', '#efeae0', 0.9, 0);
  const ink = slot('ink-solid', '#2a2836', 0.8, 0);

  const skirt = slot('skirt', '#b7b2c8', 0.92, 0);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(222, 1.8, 286), skirt);
  plinth.position.set(0, -0.95, -6); plinth.receiveShadow = true; g.add(plinth);
  const plaza = new THREE.Shape();
  plaza.moveTo(-108, -128); plaza.lineTo(108, -128); plaza.lineTo(108, 140); plaza.lineTo(-108, 140); plaza.closePath();
  const pit = new THREE.Path();
  pit.moveTo(17, 74); pit.lineTo(17, 86); pit.lineTo(33, 86); pit.lineTo(33, 74); pit.closePath();
  plaza.holes.push(pit);
  const baseGeo = new THREE.ShapeGeometry(plaza, 1); baseGeo.rotateX(-Math.PI / 2);
  const base = new THREE.Mesh(baseGeo, ground);
  base.receiveShadow = true; g.add(base);
  const seam = slot('seam', '#c8c3d6', 0.9, 0);
  for (let x = -90; x <= 90; x += 24) flat(g, 0.08, 250, x, 0.012, -4, seam);
  for (let z = -110; z <= 110; z += 24) flat(g, 200, 0.08, 0, 0.012, z, seam);
  g.add(disc(R_IN - 0.35, 0.02, pitch));
  const trackMesh = ring(R_IN, R_OUT, 0.035, track); g.add(trackMesh);
  for (let i = 0; i <= 6; i++) {
    const r = R_IN + 0.16 + i * 1.22;
    if (r > R_OUT - 0.18) break;
    g.add(ring(r, r + 0.07, 0.055, line));
  }
  flat(g, 0.16, 7.6, (R_IN + R_OUT) / 2, 0.07, 6, line);

  const courtOuter = slot('court-outer', '#79a6a4', 0.72, 0);
  const bw = 1.7;
  flat(g, COURT.hx * 2 + bw * 2, bw, COURT.x, 0.045, -(COURT.hz + bw / 2), courtOuter);
  flat(g, COURT.hx * 2 + bw * 2, bw, COURT.x, 0.045, COURT.hz + bw / 2, courtOuter);
  flat(g, bw, COURT.hz * 2, COURT.x - COURT.hx - bw / 2, 0.045, 0, courtOuter);
  flat(g, bw, COURT.hz * 2, COURT.x + COURT.hx + bw / 2, 0.045, 0, courtOuter);
  const courtRail = slot('court-rail', '#d9d4e6', 0.7, 0.05);
  const courtInner = new THREE.Mesh(new THREE.PlaneGeometry(COURT.hx * 2, COURT.hz * 2), court);
  courtInner.rotation.x = -Math.PI / 2; courtInner.position.set(COURT.x, 0.08, COURT.z); courtInner.receiveShadow = true; g.add(courtInner);
  const fenceY = 1.05;
  const courtFence = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, len), courtRail);
    rail.position.set(mx, fenceY, mz); rail.rotation.y = yaw; g.add(rail);
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, len), courtRail);
    curb.position.set(mx, 0.07, mz); curb.rotation.y = yaw; g.add(curb);
    const steps = Math.max(2, Math.round(len / 8));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      box(g, 0.08, fenceY, 0.08, x0 + (x1 - x0) * t, fenceY / 2, z0 + (z1 - z0) * t, courtRail, 0.02);
    }
  };
  const fx0 = COURT.x - COURT.hx - 2.1;
  const fx1 = COURT.x + COURT.hx + 2.1;
  const fz0 = -(COURT.hz + 2.1);
  const fz1 = COURT.hz + 2.1;
  courtFence(fx0, fz0, fx1, fz0);
  courtFence(fx0, fz1, fx1, fz1);
  courtFence(fx1, fz0, fx1, fz1);
  courtFence(fx0, fz0, fx0, -8);
  courtFence(fx0, 8, fx0, fz1);

  flat(g, 0.14, PITCH.hz * 2, 0, 0.07, 0, line);
  flat(g, PITCH.hx * 2, 0.14, 0, 0.07, 0, line);
  flat(g, PITCH.hx * 2, 0.12, 0, 0.07, -PITCH.hz, line);
  flat(g, PITCH.hx * 2, 0.12, 0, 0.07, PITCH.hz, line);
  flat(g, 0.12, PITCH.hz * 2, -PITCH.hx, 0.07, 0, line);
  flat(g, 0.12, PITCH.hz * 2, PITCH.hx, 0.07, 0, line);
  const circle = new THREE.Mesh(new THREE.RingGeometry(9.15, 9.32, 64), line);
  circle.rotation.x = -Math.PI / 2; circle.position.y = 0.07; g.add(circle);
  const spot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16), line);
  spot.rotation.x = -Math.PI / 2; spot.position.y = 0.075; g.add(spot);
  for (const end of [-1, 1]) {
    const gz = end * PITCH.hz;
    const dir = -end;
    flat(g, 40.32, 0.12, 0, 0.075, gz + dir * 16.5, line);
    flat(g, 0.12, 16.5, -20.16, 0.075, gz + dir * 8.25, line);
    flat(g, 0.12, 16.5, 20.16, 0.075, gz + dir * 8.25, line);
    flat(g, 18.32, 0.1, 0, 0.078, gz + dir * 5.5, line);
    flat(g, 0.1, 5.5, -9.16, 0.078, gz + dir * 2.75, line);
    flat(g, 0.1, 5.5, 9.16, 0.078, gz + dir * 2.75, line);
    const pen = new THREE.Mesh(new THREE.CircleGeometry(0.18, 12), line);
    pen.rotation.x = -Math.PI / 2; pen.position.set(0, 0.08, gz + dir * 11); g.add(pen);
    const arc = new THREE.Mesh(new THREE.RingGeometry(9.15, 9.3, 28, 1, end < 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI), line);
    arc.rotation.x = -Math.PI / 2; arc.position.set(0, 0.078, gz + dir * 11); g.add(arc);
  }

  flat(g, COURT.hx * 2, 0.1, COURT.x, 0.08, COURT.z, line);
  flat(g, 0.1, COURT.hz * 2, COURT.x, 0.08, COURT.z, line);
  const mid = new THREE.Mesh(new THREE.RingGeometry(1.8, 1.96, 32), line);
  mid.rotation.x = -Math.PI / 2; mid.position.set(COURT.x, 0.085, COURT.z); g.add(mid);
  for (const end of [-1, 1]) {
    const bz = COURT.z + end * COURT.hz;
    const dir = -end;
    flat(g, 4.9, 0.08, COURT.x, 0.085, bz + dir * 5.8, line);
    flat(g, 0.08, 5.8, COURT.x - 2.45, 0.085, bz + dir * 2.9, line);
    flat(g, 0.08, 5.8, COURT.x + 2.45, 0.085, bz + dir * 2.9, line);
    const ft = new THREE.Mesh(new THREE.RingGeometry(1.8, 1.94, 24, 1, end < 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI), line);
    ft.rotation.x = -Math.PI / 2; ft.position.set(COURT.x, 0.088, bz + dir * 5.8); g.add(ft);
    const three = new THREE.Mesh(new THREE.RingGeometry(6.25, 6.4, 28, 1, end < 0 ? 0.35 : Math.PI + 0.35, Math.PI - 0.7), line);
    three.rotation.x = -Math.PI / 2; three.position.set(COURT.x, 0.086, bz + dir * 1.4); g.add(three);
  }

  // 西看台：紫灰承托 + 分区薄荷绿/蓝绿厚座，不是细杆。
  const seatFallback = new THREE.Group(); seatFallback.name = 'seat-fallback';
  for (let i = 0; i < 8; i++) {
    const x = -51.4 - i * 2.05;
    const top = 0.85 + i * 0.82;
    const pad = i % 2 ? seatAlt : seat;
    box(seatFallback, 1.95, top, 82, x, top / 2, 0, stand, 0.08);
    box(seatFallback, 1.72, 0.32, 80, x + 0.06, top + 0.14, 0, pad, 0.06);
    box(seatFallback, 0.28, 0.62, 80, x - 0.7, top + 0.48, 0, pad, 0.05);
  }
  g.add(seatFallback);
  box(g, 12.4, 0.28, 80, -68.4, 7.48, 0, stand, 0.04);
  box(g, 0.7, 1.05, 78, -73.5, 8.05, 0, stand, 0.04);
  const roof = archRoof(100, -76.8, -46.4, 8.35, 12.6, 9.15, 0.62, 0.7, roofMat);
  roof.position.z = 0; g.add(roof);
  box(g, 0.42, 0.7, 100, -46.6, 9.35, 0, trim, 0.05);
  for (const z of [-42, -30, -18, -6, 6, 18, 30, 42]) box(g, 30, 0.22, 0.28, -61, 10.6, z, roofMat, 0.04);
  for (const z of [-36, -24, -8, 8, 24, 36]) {
    box(g, 0.38, 9.1, 0.38, -49.4, 4.55, z, stone, 0.06, true);
    box(g, 0.28, 1.35, 0.28, -73.2, 8.15, z, metal, 0.04);
  }
  for (const z of [-30, -10, 10, 30]) target(g, -72.55, 8.55, z, ink, paper);
  const railMat = metal;
  for (const y of [7.95, 8.55]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 74), railMat);
    rail.position.set(-62.35, y, 0); g.add(rail);
  }
  for (let z = -36; z <= 36; z += 4) {
    if (Math.abs(z) < 3) continue;
    box(g, 0.06, 0.7, 0.06, -62.35, 8.2, z, railMat, 0.02);
  }

  // 东侧只留外缘短看台，不压在篮球场上。
  const eastFallback = new THREE.Group(); eastFallback.name = 'east-fallback';
  for (let i = 0; i < 4; i++) {
    const x = 93.2 + i * 1.7;
    const top = 0.55 + i * 0.48;
    const pad = i % 2 ? seatAlt : seat;
    box(eastFallback, 1.55, top, 22, x, top / 2, 0, stand, 0.05);
    box(eastFallback, 1.35, 0.22, 20.5, x, top + 0.1, 0, pad, 0.03);
  }
  box(eastFallback, 7.2, 0.16, 24, 96.2, 2.7, 0, roofMat, 0.04);
  g.add(eastFallback);
  plaque(g, '东看台', 80.2, 1.7, 18.6, -Math.PI / 2, 2.4);

  // 北侧：记录室、计分塔、设备控制室
  const rec = { x: -25, z: -108.2 };
  box(g, 1.25, 4.5, 12.2, -33.35, 2.25, rec.z, stand, 0.06, true);
  box(g, 1.25, 4.5, 12.2, -16.65, 2.25, rec.z, stand, 0.06, true);
  box(g, 16.8, 4.5, 1.2, rec.x, 2.25, -113.85, stand, 0.06, true);
  box(g, 6.6, 4.5, 1.15, -30.6, 2.25, -102.7, stand, 0.05, true);
  box(g, 6.2, 4.5, 1.15, -19.5, 2.25, -102.7, stand, 0.05, true);
  ridgeRoof(g, 22.4, 14.2, 1.85, rec.x + 1.2, 4.55, rec.z, roofMat);
  box(g, 3.2, 1.35, 0.08, -21.2, 2.15, -102.05, glass, 0.02);
  box(g, 1.45, 2.2, 0.1, -28.6, 1.15, -102.02, trim, 0.02);
  plaque(g, '记录室', rec.x, 3.55, -101.7, 0, 3.2);
  box(g, 6.4, 0.9, 1.1, rec.x - 2, 0.5, -110.2, stand, 0.05);
  box(g, 5.2, 2.2, 0.35, rec.x + 2.4, 1.4, -113.4, trim, 0.04);
  for (const x of [-2.2, -0.4, 1.4]) box(g, 0.7, 0.08, 0.4, rec.x + x, 1.55, -113.1, paper, 0.02);

  const ctrl = { x: 25, z: -108.2 };
  box(g, 1.15, 4.55, 12.4, 16.6, 2.28, ctrl.z, stand, 0.06, true);
  box(g, 1.15, 4.55, 12.4, 33.4, 2.28, ctrl.z, stand, 0.06, true);
  box(g, 18, 4.55, 1.2, ctrl.x, 2.28, -113.9, stand, 0.06, true);
  box(g, 7.1, 4.55, 1.15, 19.6, 2.28, -103.45, stand, 0.05, true);
  box(g, 5.1, 4.55, 1.15, 31.4, 2.28, -103.45, stand, 0.05, true);
  box(g, 5.4, 1.55, 1.15, 26, 3.75, -103.45, stand, 0.04);
  ridgeRoof(g, 22.6, 14.6, 1.8, ctrl.x - 1.4, 4.6, ctrl.z, roofMat);
  box(g, 3.4, 1.15, 0.08, 19.5, 2.35, -102.75, glass, 0.02);
  box(g, 2.4, 1.15, 0.08, 31.5, 2.35, -102.75, glass, 0.02);
  plaque(g, '设备控制室', ctrl.x, 3.72, -102.55, 0, 4.8);
  box(g, 3.2, 0.85, 1.2, 22.4, 0.5, -110.4, stand, 0.04);
  box(g, 2.4, 0.85, 1.2, 29.2, 0.5, -110.6, stand, 0.04);
  terminal(g, 'HOME  0\nAWAY  1\nTIME  00:01', 22.2, 1.35, -110.7, 0.4);
  terminal(g, 'THE LAST\nSECOND', 29.4, 1.35, -110.9, -0.5);
  box(g, 0.9, 0.7, 0.08, 33.15, 1.6, -111, trim, 0.02);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2.4, 8), metal);
  pipe.rotation.z = Math.PI / 2; pipe.position.set(32.2, 1.15, -111); g.add(pipe);
  plaque(g, 'TRANSFER', 32.6, 1.85, -110.2, -Math.PI / 2, 1.6);

  const tz = TOWER.z;
  box(g, 13.4, 2.7, 10.6, 0, 1.35, tz, towerMat, 0.12, true);
  box(g, 8.2, 6.4, 6.4, 0, 5.85, tz - 0.2, towerMat, 0.1, true);
  box(g, 8.6, 0.28, 6.7, 0, 2.85, tz - 0.2, trim, 0.04);
  for (const sx of [-3.55, 3.55]) {
    for (const sz of [-2.7, 2.7]) box(g, 0.62, 7.4, 0.62, sx, 5.15, tz - 0.2 + sz, trim, 0.05, true);
  }
  box(g, 9.6, 0.22, 7.2, 0, 9.15, tz - 0.2, roofMat, 0.04);
  box(g, 11.6, 4.35, 2.4, 0, 11.55, -103.55, towerMat, 0.08, true);
  box(g, 12.4, 0.42, 3.3, 0, 13.9, -103.4, roofMat, 0.05);
  box(g, 0.12, 2.5, 0.12, -3.5, 15.3, -103.6, metal, 0.02);
  box(g, 0.1, 3.3, 0.1, 3.15, 15.7, -103.5, metal, 0.02);
  box(g, 0.7, 0.12, 0.7, -3.5, 16.6, -103.6, metal, 0.02);
  box(g, 0.55, 0.1, 0.55, 3.15, 17.4, -103.5, metal, 0.02);
  plaque(g, '计分塔', 0, 8.55, -102.15, 0, 2.4);
  const score = boardTexture();
  const screenMat = new THREE.MeshBasicMaterial({ map: score.tex, toneMapped: false });
  screenMat.userData.slot = 'score-screen'; screenMat.userData.bloom = true;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(9.4, 3.55), screenMat);
  screen.position.set(0, 11.55, -102.22); g.add(screen);
  const loop = boardTexture();
  const loopScreen = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.35), new THREE.MeshBasicMaterial({ map: loop.tex, toneMapped: false }));
  loopScreen.position.set(0, 1.55, -102.55); g.add(loopScreen);

  // 塔下两台：左 DELETE，右 DISABLE LOOP
  for (const [x, word] of [[-3.2, 'DELETE'], [3.2, 'DISABLE LOOP']]) {
    box(g, 1.7, 1.05, 0.85, x, 0.52, -99.2, trim, 0.06, true);
    box(g, 1.15, 0.08, 0.55, x, 1.08, -99.15, x < 0 ? ink : metal, 0.02);
    plaque(g, word, x, 1.45, -98.7, 0, x < 0 ? 1.8 : 2.5);
  }

  // 南门：浅石门墩 + 铁栅。门扇朝内打开，出生点在门内。
  for (const dir of [-1, 1]) {
    box(g, 2.35, 0.45, 2.55, dir * 6.7, 0.22, 116.2, trim, 0.08, true);
    box(g, 2.05, 5.55, 2.15, dir * 6.7, 3.2, 116.2, stone, 0.1, true);
    box(g, 2.45, 0.38, 2.45, dir * 6.7, 6.15, 116.2, stone, 0.06);
  }
  box(g, 11.2, 0.38, 1.7, 0, 6.25, 116.15, stone, 0.05);
  gateLeaf(g, -1, metal); gateLeaf(g, 1, metal);
  fenceRun(g, -96, 116.3, -8.35, 116.3, stone, metal);
  fenceRun(g, 8.35, 116.3, 96, 116.3, stone, metal);
  fenceRun(g, -96, -126.8, -6.4, -126.8, stone, metal);
  fenceRun(g, 6.4, -126.8, 96, -126.8, stone, metal);
  fenceRun(g, -96, -126.8, -96, 116.3, stone, metal);
  fenceRun(g, 96, -126.8, 96, 116.3, stone, metal);
  for (const dir of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.7, 3.2), metal);
    wing.position.set(dir * 4.7, 0.9, -126.7); wing.rotation.y = dir * 0.55; g.add(wing);
  }

  // 登记处
  box(g, 4.6, 1.05, 1.45, -9.7, 0.52, 108.2, stand, 0.06, true);
  box(g, 5.3, 0.12, 1.9, -9.7, 1.12, 108.15, roofMat, 0.04);
  box(g, 0.12, 1.35, 0.12, -11.85, 1.7, 108.7, stone, 0.02);
  box(g, 0.12, 1.35, 0.12, -7.55, 1.7, 108.7, stone, 0.02);
  box(g, 4.5, 0.1, 1.15, -9.7, 2.4, 108.7, roofMat, 0.03);
  plaque(g, '登记处', -9.7, 1.7, 109.15, 0, 2.2);
  box(g, 0.55, 0.08, 0.4, -10.5, 1.12, 108.5, paper, 0.02);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.16, 10), glass);
  cup.position.set(-8.9, 1.18, 108.35); g.add(cup);
  box(g, 0.16, 0.1, 0.16, -9.4, 1.15, 108.55, ink, 0.02);
  plaque(g, '今天也开放。\n——稞子哥', -3.2, 1.55, 112.2, 0, 2.2, '#2a2830', '#f3efe4');
  box(g, 0.08, 1.4, 0.08, -3.2, 0.7, 112.2, metal, 0.02);

  // 灯塔占位，GLB 载入后撤掉
  const lamps = new THREE.Group(); lamps.name = 'lamp-fallback';
  for (const [x, z] of [[-54, 88], [54, 88], [-54, -88], [54, -88]]) {
    box(lamps, 0.4, 16, 0.4, x, 8, z, metal, 0.04, true);
    box(lamps, 3.2, 0.25, 0.8, x, 15.6, z, metal, 0.04);
  }
  g.add(lamps);
  const goals = new THREE.Group(); goals.name = 'goal-fallback';
  for (const z of [-52.7, 52.7]) {
    box(goals, 7.5, 0.12, 0.12, 0, 2.44, z, metal, 0.03);
    box(goals, 0.12, 2.44, 0.12, -3.7, 1.22, z, metal, 0.03);
    box(goals, 0.12, 2.44, 0.12, 3.7, 1.22, z, metal, 0.03);
  }
  g.add(goals);

  // 篮球架（参考图的白框橙圈；Polyfork 只有住宅移动篮架，不采用）
  for (const end of [-1, 1]) {
    const z = COURT.z + end * (COURT.hz + 0.85);
    box(g, 0.16, 3.15, 0.16, COURT.x, 1.58, z, metal, 0.04, true);
    box(g, 1.8, 1.05, 0.08, COURT.x, 3.15, z + end * -0.15, paper, 0.03);
    box(g, 0.45, 0.38, 0.02, COURT.x, 2.95, z + end * -0.2, trim, 0.01);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.035, 8, 20), new THREE.MeshStandardMaterial({ color: '#d4652e', roughness: 0.45, metalness: 0.4 }));
    rim.rotation.x = Math.PI / 2; rim.position.set(COURT.x, 2.72, z + end * -0.55); g.add(rim);
    const net = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 0.42, 8, 1, true), new THREE.MeshBasicMaterial({ color: '#f4f1ea', wireframe: true }));
    net.position.set(COURT.x, 2.48, z + end * -0.55); g.add(net);
  }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), slot('ball', '#d4763a', 0.7, 0.02));
  ball.castShadow = true; g.add(ball);

  // 地下战术舱：地面开孔，南侧坡道下去。顶板只盖住舱室北半。
  box(g, 16.4, 0.2, 10.2, 25, -3.28, -81.2, trim, 0.04);
  box(g, 0.35, 3.3, 10.4, 17.15, -1.6, -81, stand, 0.04);
  box(g, 0.35, 3.3, 10.4, 32.85, -1.6, -81, stand, 0.04);
  box(g, 15.6, 3.3, 0.35, 25, -1.6, -85.7, stand, 0.04);
  box(g, 14.8, 0.22, 6.2, 25, -0.12, -82.6, stand, 0.04);
  plaque(g, 'TACTICAL TRAINING', 25, 0.85, -74.6, 0, 4.4);
  const stair = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.18, 6.4), stand);
  stair.position.set(25, -1.5, -77.2); stair.rotation.x = -0.46; g.add(stair);
  box(g, 2.4, 1.1, 1.4, 24.2, -2.6, -83.2, trim, 0.06);
  terminal(g, 'TACTICAL TRAINING\nMATCHMAKING...\nWAITING TIME\n71:42:09', 24.2, -1.7, -82.4, 0);
  box(g, 0.7, 0.08, 0.45, 28.4, -2.35, -83.4, paper, 0.02);

  // 西看台北端通风道，沿坡降到控制室南侧
  box(g, 8.6, 0.22, 54, -65, 7.38, -67, stand, 0.03);
  box(g, 0.28, 2.15, 50, -69.3, 8.45, -66, trim, 0.03);
  box(g, 0.28, 2.15, 50, -60.7, 8.45, -66, trim, 0.03);
  box(g, 8.8, 0.16, 50, -65, 9.55, -66, stand, 0.03);
  const slope = new THREE.Mesh(new THREE.BoxGeometry(94.4, 0.22, 4.2), stand);
  slope.position.set(-23, 3.72, -95.15);
  slope.rotation.z = -Math.atan2(7.5, 94);
  g.add(slope);
  for (const z of [-97.35, -92.95]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(90, 1.35, 0.18), trim);
    wall.position.set(-22, 4.55, z);
    wall.rotation.z = slope.rotation.z;
    g.add(wall);
  }
  const flickerMat = new THREE.MeshStandardMaterial({ color: '#d7d2c4', emissive: '#f0e2b0', emissiveIntensity: 0.35, roughness: 0.5 });
  flickerMat.userData.slot = 'vent-light';
  for (const z of [-48, -62, -78]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.35), flickerMat);
    lamp.position.set(-65, 9.35, z);
    lamp.onBeforeRender = () => { flickerMat.emissiveIntensity = 0.15 + 0.55 * (Math.sin(performance.now() / 160) > 0.15 ? 1 : 0.2); };
    g.add(lamp);
  }
  for (let i = 0; i < 7; i++) box(g, 0.02, 0.35, 0.7, -60.85, 5.3 - i * 0.15, -70 - i * 3.1, ink, 0.01);
  plaque(g, '已经够了。', -40, 5.15, -96.55, Math.PI, 2.2, '#d7d2cc', '#2a2836');

  // 看台下维护门
  box(g, 0.12, 2.15, 1.7, -53.7, 1.08, 16, trim, 0.04);
  plaque(g, '维护', -53.5, 2.15, 16, Math.PI / 2, 1.3);

  const inkG = new THREE.Group();
  [['decal/ink_blot_01_512.png', 45.6, -6.2, 1.7], ['decal/ink_blot_02_512.png', 47.4, -1.1, 1.25], ['decal/ink_blot_03_256.png', 44.2, 3.6, 1.05], ['decal/ink_splash_04_512.png', 46.8, 8.1, 1.45], ['decal/ink_drip_05_256.png', 43.6, 12.4, 0.85]].forEach(([file, x, z, s]) => {
    const map = tex('stadium/' + file, { srgb: true });
    const im = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    im.userData.slot = 'ink';
    const p = new THREE.Mesh(new THREE.PlaneGeometry(s, s), im);
    p.rotation.x = -Math.PI / 2; p.position.set(x, 0.09, z); p.renderOrder = 3; inkG.add(p);
  });
  g.add(inkG);

  const crowd = new THREE.InstancedMesh(RB(0.48, 1.05, 0.36, 0.14), slot('crowd', '#b7bcc4'), 48);
  crowd.count = 0; crowd.castShadow = true; g.add(crowd);
  plaque(g, '西侧看台', -48.6, 6.6, 22, Math.PI / 2, 3.1);

  ground.color.set('#d7d3e4'); ground.roughness = 0.88; ground.metalness = 0;
  pitch.color.set('#8bad6a'); pitch.roughness = 0.94;
  track.color.set('#c46a7a'); track.roughness = 0.9;
  court.color.set('#c47a7e'); court.roughness = 0.78;
  courtOuter.color.set('#79a6a4'); courtOuter.roughness = 0.8;
  towerMat.color.set('#c9c5d6'); towerMat.roughness = 0.72;
  stand.color.set('#c1bdce'); stand.roughness = 0.84;
  roofMat.color.set('#e4e0f0'); roofMat.roughness = 0.7;
  stone.color.set('#e7e3f2'); stone.roughness = 0.74;

  const dummy = new THREE.Object3D();
  const api = {
    group: g, track, pitch, ground, score, loop, materials: MATERIALS, ball,
    setLoop(text) {
      const ctx = loop.ctx, w = loop.canvas.width;
      ctx.fillStyle = '#161c22'; ctx.fillRect(0, 0, w, loop.canvas.height);
      ctx.fillStyle = '#d5eee4'; ctx.font = '600 36px sans-serif'; ctx.textAlign = 'left';
      String(text).split('\n').forEach((row, i) => ctx.fillText(row, 28, 64 + i * 48));
      loop.tex.needsUpdate = true;
    },
    setMood(kind) {
      if (kind === 'purge') { pitch.color.set('#b7e0b0'); track.color.set('#f0b2aa'); ground.color.set('#f4f7fb'); }
      else if (kind === 'truth') { pitch.color.set('#d5e0c4'); track.color.set('#e4c8bc'); ground.color.set('#e6e2d8'); }
      else { pitch.color.set('#8bad6a'); track.color.set('#c46a7a'); ground.color.set('#d7d3e4'); }
    },
    setInk(on) { inkG.scale.setScalar(on ? 1.35 : 0.72); },
    setCrowd(n, px, pz) {
      crowd.count = n;
      for (let i = 0; i < n; i++) {
        const row = i % 7;
        const along = ((i * 19) % 54) - 27;
        if (i % 2) dummy.position.set(76.2, 1.05, ((i * 3) % 10) - 4);
        else dummy.position.set(-53.4 - row * 1.5, 0.85 + row * 0.7, along);
        if (px != null) dummy.position.lerp(new THREE.Vector3(px, dummy.position.y, pz), 0.05 * (i % 4));
        dummy.scale.setScalar(1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
        crowd.setMatrixAt(i, dummy.matrix);
      }
      crowd.instanceMatrix.needsUpdate = true;
    },
  };
  api.setScore = (scoreState, blink) => { drawScore(score.ctx, scoreState, blink); score.tex.needsUpdate = true; };
  api.ready = dress(g);
  return api;
}
