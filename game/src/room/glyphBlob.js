import * as THREE from 'three';

// 玩家「确认身份前」的样子（参考 美术/参考图/序章P01-P04/P01_c、P02、P03①②）：
// 奶白粗体立体 404 字块（真实挤出几何）+ 断图图标牌 + 透明贴图棋盘格牌 + 紫色像素方块聚成的一大团（约 1.5 倍人高），下方散着碎屑；没有人形。
// 坠落、落地、P-02、身份确认都用这一团；确认后：方块一批批从团里飞出，按 鞋 → 腿 → 上衣 → 手臂 → 头 拼成造型，剩下的团在旁边越缩越小（P03②）。
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const canvasTex = (draw, n = 128) => { const c = document.createElement('canvas'); c.width = c.height = n; draw(c.getContext('2d'), n); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
const iconTex = () => canvasTex((g, n) => { // 断图图标
  g.fillStyle = '#EDE7DA'; g.fillRect(0, 0, n, n);
  rr(g, 14, 14, n - 28, n - 28, 8); g.fillStyle = '#3A3550'; g.fill();
  g.fillStyle = '#EDE7DA'; g.beginPath(); g.moveTo(22, n - 22); g.lineTo(54, 58); g.lineTo(74, 80); g.lineTo(88, 66); g.lineTo(n - 22, n - 22); g.fill();
  g.beginPath(); g.arc(n - 40, 42, 10, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#3A3550'; g.lineWidth = 7; g.beginPath(); g.moveTo(n - 30, 6); g.lineTo(n - 50, 56); g.lineTo(n - 36, 68); g.lineTo(n - 54, n - 4); g.stroke(); // 裂缝
});
const checkTex = () => canvasTex((g, n) => { const k = n / 6; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { g.fillStyle = (i + j) % 2 ? '#D9D5E0' : '#8E8A9A'; g.fillRect(i * k, j * k, k, k); } });
const purpleCheckTex = () => canvasTex((g, n) => { const k = n / 4; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#7A44B4' : '#2C1A44'; g.fillRect(i * k, j * k, k, k); } }, 32);

// 粗体「4」「0」轮廓（单位高 1，挤出成实体，倒圆角）
function glyphGeo(ch) {
  let s;
  if (ch === '0') {
    s = new THREE.Shape(); const W = 0.74, H = 1, R = 0.34; s.moveTo(R, 0); s.lineTo(W - R, 0); s.quadraticCurveTo(W, 0, W, R); s.lineTo(W, H - R); s.quadraticCurveTo(W, H, W - R, H); s.lineTo(R, H); s.quadraticCurveTo(0, H, 0, H - R); s.lineTo(0, R); s.quadraticCurveTo(0, 0, R, 0);
    const h = new THREE.Path(), x0 = 0.24, x1 = 0.5, y0 = 0.22, y1 = 0.78, r = 0.13; h.moveTo(x0 + r, y0); h.quadraticCurveTo(x0, y0, x0, y0 + r); h.lineTo(x0, y1 - r); h.quadraticCurveTo(x0, y1, x0 + r, y1); h.lineTo(x1 - r, y1); h.quadraticCurveTo(x1, y1, x1, y1 - r); h.lineTo(x1, y0 + r); h.quadraticCurveTo(x1, y0, x1 - r, y0); h.lineTo(x0 + r, y0); s.holes.push(h);
  } else {
    s = new THREE.Shape([[0, 0.2], [0.44, 0.2], [0.44, 0], [0.66, 0], [0.66, 0.2], [0.8, 0.2], [0.8, 0.42], [0.66, 0.42], [0.66, 1], [0.42, 1], [0, 0.42]].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes.push(new THREE.Path([[0.24, 0.42], [0.44, 0.42], [0.44, 0.7]].map(([x, y]) => new THREE.Vector2(x, y))));
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 4, curveSegments: 10 });
  g.center(); g.computeVertexNormals(); return g;
}

export function makeGlyphBlob(camera) {
  const g = new THREE.Group(); g.visible = false; g.scale.setScalar(SCALE);
  const core = new THREE.Group(); g.add(core);
  const R = rng(404), V = (x, y, z) => new THREE.Vector3(x, y, z);
  const tiles = [], cubes = [], debris = [];
  const fib = (i, n, r) => { const y = 1 - (i + 0.5) / n * 2, rad = Math.sqrt(1 - y * y), a = i * 2.39996; return V(Math.cos(a) * rad * r * 0.92, y * r, Math.sin(a) * rad * r * 0.92); };
  // 外壳点：朝镜头的一面优先给字块和牌子（镜头大致在 +Z、偏上）
  const VIEW = V(0, 0.5, 0.87).normalize();
  const shell = Array.from({ length: 48 }, (_, i) => fib(i, 48, 0.64)).sort((a, b) => b.dot(VIEW) - a.dot(VIEW));
  const cream = new THREE.MeshStandardMaterial({ color: '#F0E8D8', roughness: 0.5, emissive: '#5A5048', emissiveIntensity: 0.35 });
  const gGeo = { 4: glyphGeo('4'), 0: glyphGeo('0') }, iT = iconTex(), cT = checkTex();
  const side = new THREE.MeshStandardMaterial({ color: '#CFC8D8', roughness: 0.6, emissive: '#3A3448', emissiveIntensity: 0.3 });
  const tileMat = (t) => [side, side, side, side, new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, emissive: '#FFFFFF', emissiveMap: t, emissiveIntensity: 0.22 }), side];
  const tileGeo = new THREE.BoxGeometry(1, 1, 0.12);
  const kinds = ['4', '0', 'i', '4', 'c', '0', 'i', 'c', '4', 'c', '0', 'i', 'c', 'i', 'c', 'c', 'i', 'c'];
  const front = shell.slice(0, 34); // 朝镜头的 34 个点里隔开取，字块不挤成一排
  kinds.forEach((k, i) => {
    const glyph = k === '4' || k === '0';
    const o = glyph ? new THREE.Mesh(gGeo[k], cream) : new THREE.Mesh(tileGeo, tileMat(k === 'i' ? iT : cT));
    const sz = glyph ? 0.27 + R() * 0.05 : 0.2 + R() * 0.04; o.scale.setScalar(sz); o.castShadow = true; core.add(o);
    const base = front[(i * 13) % 34].clone().multiplyScalar(glyph ? 1.02 : 0.97);
    tiles.push({ o, base, sz, ph: R() * 6, tilt: V((R() - 0.5) * 0.5, (R() - 0.5) * 0.6, (R() - 0.5) * 0.5) });
  });
  // 紫色像素方块
  const box = new THREE.BoxGeometry(1, 1, 1), pc = purpleCheckTex();
  const cubeMats = [
    new THREE.MeshStandardMaterial({ color: '#6A34A0', emissive: '#40186C', emissiveIntensity: 0.55, roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: '#9256D0', emissive: '#4C2280', emissiveIntensity: 0.55, roughness: 0.55 }),
    new THREE.MeshStandardMaterial({ color: '#2E1C46', emissive: '#1C0E30', emissiveIntensity: 0.5, roughness: 0.65 }),
    new THREE.MeshStandardMaterial({ map: pc, emissive: '#2A1050', emissiveIntensity: 0.5, roughness: 0.65 }),
    new THREE.MeshStandardMaterial({ color: '#E6E0D4', emissive: '#6E6878', emissiveIntensity: 0.35, roughness: 0.6 }),
  ];
  for (let i = 0; i < 170; i++) {
    const m = new THREE.Mesh(box, cubeMats[i % 7 === 0 ? 4 : i % 4]), sz = 0.05 + R() * 0.07;
    const base = fib(i, 170, 0.18 + R() * 0.38); m.scale.setScalar(sz); m.rotation.set(R() * 3, R() * 3, R() * 3); core.add(m);
    cubes.push({ o: m, base, sz, ph: R() * 6, spin: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(2) });
  }
  // 下方碎屑：小字块、小方块散在圆环一圈（世界里贴近地面）
  for (let i = 0; i < 26; i++) {
    const a = R() * Math.PI * 2, r = 0.55 + R() * 0.55, glyph = i % 4 === 0;
    const o = glyph ? new THREE.Mesh(gGeo[i % 8 === 0 ? 4 : 0], cream) : new THREE.Mesh(box, cubeMats[i % 5]);
    const sz = glyph ? 0.08 + R() * 0.03 : 0.035 + R() * 0.03; o.scale.setScalar(sz); o.rotation.set(R() * 0.6, R() * 6, R() * 0.6); g.add(o);
    debris.push({ o, glyph, base: V(Math.cos(a) * r, (0.04 - CENTER_Y) / SCALE + R() * 0.08, Math.sin(a) * r * 0.8), sz, ph: R() * 6, up: 0.5 + R() * 1.2 });
  }
  // 自带的柔光：黑房间里也看得清
  const light = new THREE.PointLight('#D9CCFF', 0, 9, 1.6); light.position.set(0, 0.15, 0.75); g.add(light);
  const fill = new THREE.PointLight('#FFE8D0', 0, 6, 1.8); fill.position.set(0.3, 0.9, 1.1); g.add(fill);

  const qCam = new THREE.Quaternion(), qInv = new THREE.Quaternion(), qJit = new THREE.Quaternion(), e3 = new THREE.Euler();
  const faceCam = (s) => { core.getWorldQuaternion(qInv).invert(); camera.getWorldQuaternion(qCam); e3.set(s.tilt.x, s.tilt.y, s.tilt.z); qJit.setFromEuler(e3); s.o.quaternion.copy(qInv).multiply(qCam).multiply(qJit); };
  let asm = null;
  const ease3 = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const T0 = 0.15, GAP = 0.26, FLY = 0.5;
  const api = {
    g, light, DUR: 1.75, CENTER_Y, SCALE,
    reset() { asm = null; core.position.set(0, 0, 0); core.scale.setScalar(1); tiles.forEach((t) => { t.o.visible = true; }); cubes.forEach((c) => { core.add(c.o); c.o.visible = true; }); debris.forEach((d) => { d.o.visible = true; }); },
    // 常态：轻轻晃、轻微变形；字块和牌子始终大致朝镜头（好认）。trail 0..1 = 坠落中碎屑被甩在上方
    pose(t, { trail = 0, alpha = 1 } = {}) {
      if (asm) return;
      core.rotation.set(Math.sin(t * 0.4) * 0.08, Math.sin(t * 0.3) * 0.35, 0); core.updateMatrixWorld(true);
      for (const s of tiles) { s.o.position.copy(s.base).multiplyScalar(1 + 0.04 * Math.sin(t * 1.3 + s.ph)); s.o.scale.setScalar(s.sz * alpha); faceCam(s); }
      for (const c of cubes) { c.o.position.copy(c.base).multiplyScalar(1 + 0.07 * Math.sin(t * 1.1 + c.ph)); c.o.rotation.x += 0.004 * c.spin.x; c.o.rotation.y += 0.004 * c.spin.y; c.o.scale.setScalar(c.sz * alpha); }
      for (const d of debris) { d.o.position.copy(d.base); d.o.position.y += 0.03 * Math.sin(t * 1.6 + d.ph) + trail * d.up; d.o.scale.setScalar(d.sz * alpha); }
      light.intensity = 9 * alpha; fill.intensity = 3 * alpha;
    },
    // 确认：stages = hero.stageMeshes()（世界坐标顶点作为方块落点）。团挪到角色右后方，边放方块边缩小
    startAssemble(stages, side = V(0.5, -0.12, -0.05)) {
      g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert(), v = new THREE.Vector3(), R2 = rng(77);
      const pick = (s) => { const ms = stages[s].length ? stages[s] : stages.flat(); const m = ms[(R2() * ms.length) | 0]; const p = m.geometry.attributes.position; return v.fromBufferAttribute(p, (R2() * p.count) | 0).applyMatrix4(m.matrixWorld).applyMatrix4(inv).clone(); };
      const weights = [0.13, 0.2, 0.27, 0.15, 0.25]; let acc = 0; const cut = weights.map((x) => (acc += x));
      const order = cubes.map((c, i) => i).sort((a, b) => cubes[a].base.y - cubes[b].base.y); // 下面的方块先走（鞋、腿）
      const all = order.map((idx, i) => { const c = cubes[idx], f = i / cubes.length, s = cut.findIndex((x) => f < x); return { c, s, to: pick(s), d: T0 + s * GAP + R2() * 0.16, out: V(R2() - 0.5, R2() * 0.6, R2() - 0.5).multiplyScalar(0.25), from: null }; });
      for (const d of debris) if (d.o.isMesh && !d.glyph) all.push({ c: { o: d.o, sz: d.sz }, s: 0, to: pick(0), d: T0 + R2() * 0.12, out: V(0, 0.3, 0), from: null, debris: true });
      asm = { all, side };
    },
    // 返回 5 段的出现进度（喂给 hero.setBuild）
    tickAssemble(e) {
      if (!asm) return null;
      const t = e, k = THREE.MathUtils.smoothstep(t, 0, 0.35);
      core.position.copy(asm.side).multiplyScalar(k); // 团挪到旁边
      const left = asm.all.filter((a) => t < a.d).length / asm.all.length; // 还没飞走的比例
      const sc = THREE.MathUtils.lerp(0.32, 1, Math.pow(left, 0.7)); core.position.y -= (1 - sc) * 0.45; core.scale.setScalar(sc * (t > api.DUR - 0.25 ? Math.max(0, (api.DUR - t) / 0.25) : 1));
      core.rotation.y += 0.01; core.updateMatrixWorld(true);
      for (const s of tiles) faceCam(s);
      for (const a of asm.all) {
        const o = a.c.o;
        if (t < a.d) { if (!a.debris) { o.position.copy(a.c.base); } continue; } // 还在团里（跟着团缩）
        if (!a.from) { a.from = o.getWorldPosition(new THREE.Vector3()).applyMatrix4(g.matrixWorld.clone().invert()); g.attach(o); o.position.copy(a.from); }
        const q = Math.min(1, (t - a.d) / FLY), ee = ease3(q), arc = Math.sin(Math.PI * q);
        o.position.lerpVectors(a.from, a.to, ee).addScaledVector(a.out, arc); o.position.y += arc * 0.2;
        const absorb = THREE.MathUtils.clamp((t - a.d - FLY) / 0.14, 0, 1);
        o.scale.setScalar(a.c.sz * (1 - 0.65 * ee) * (1 - absorb)); o.visible = absorb < 1;
        o.rotation.x += 0.2 * (1 - q); o.rotation.y += 0.16 * (1 - q);
      }
      for (const d of debris) if (!d.o.isMesh || d.glyph) d.o.scale.setScalar(d.sz * Math.max(0, 1 - t / 0.6));
      light.intensity = 9 * Math.max(0.15, left); fill.intensity = 3;
      return [0, 1, 2, 3, 4].map((s) => (t - (T0 + s * GAP + FLY * 0.8)) / 0.18);
    },
  };
  return api;
}
export const SCALE = 2.1, CENTER_Y = 1.5; // 团约 2.9m 高（≈1.5 倍角色），中心离地 1.5m
