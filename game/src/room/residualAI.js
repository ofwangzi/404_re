import * as THREE from 'three';

// 残留维护程序（残留 AI）：算力即将耗尽的系统投影 / 残影虚像。
// 全部是加色半透明层 + 自定义着色器，不写深度、不投影，靠选择性 bloom 发光。
// 层次：地面投影仪 → 投影光束 → 主体（核心光点 + 内核线框 + RGB 三色外壳 + 残缺线框 + 电量环）
//       → 3 个滞后残影 → 向上/向下剥落的像素粒子。

const NOISE = /* glsl */`
float h31(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float h11(float n){ return fract(sin(n) * 43758.5453); }
`;

// 水平切片错位（在世界 y 上分条，随机条带横向偏移）
const GLITCH_VERT = /* glsl */`
vec4 glitchWorld(vec3 pos, float split){
  vec4 w = modelMatrix * vec4(pos, 1.0);
  float slice = floor(w.y * 16.0);
  float tt = floor(uTime * 11.0);
  float on = step(1.0 - (0.05 + 0.25 * uGlitch), h11(slice * 7.13 + tt * 3.31));
  w.x += on * (h11(slice + tt * 1.7) - 0.5) * (0.12 + 0.5 * uGlitch);
  w.x += split * (1.0 + 4.0 * uGlitch * on);
  return w;
}`;

const SHELL_VS = /* glsl */`
uniform float uTime, uGlitch, uSplit;
varying vec3 vN, vV, vW, vL;
${NOISE}
${GLITCH_VERT}
void main(){
  vL = position;
  vec4 w = glitchWorld(position, uSplit);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHELL_FS = /* glsl */`
uniform vec3 uColor; uniform float uTime, uPower, uFade, uDissolve, uOpacity, uSeed;
varying vec3 vN, vV, vW, vL;
${NOISE}
void main(){
  float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.6);
  float scan = 0.25 + 0.75 * step(0.5, fract(vW.y * 30.0 - uTime * 1.7));          // 扫描线
  float roll = 0.55 + 0.45 * smoothstep(0.0, 0.12, abs(fract(vW.y * 0.9 - uTime * 0.31) - 0.5)); // 滚动暗带
  float n = vnoise(vL * 3.2 + vec3(uSeed, uTime * 0.22, -uSeed));                     // 残缺：缓慢漂移的缺口
  if (n < 0.34) discard;
  float edge = smoothstep(0.34, 0.42, n);
  if (vnoise(vL * 7.0 + 13.0) < uDissolve) discard;                                   // 消散
  float a = (0.03 + 0.9 * fr) * scan * roll * edge * uPower * uFade * uOpacity;
  gl_FragColor = vec4(uColor, a);
}`;

const LINE_VS = /* glsl */`
uniform float uTime, uGlitch, uSplit;
attribute float aRand;
varying float vR; varying vec3 vW;
${NOISE}
${GLITCH_VERT}
void main(){ vR = aRand; vec4 w = glitchWorld(position, uSplit); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const LINE_FS = /* glsl */`
uniform vec3 uColor; uniform float uTime, uPower, uFade, uDissolve, uOpacity;
varying float vR; varying vec3 vW;
${NOISE}
void main(){
  float drop = step(0.35 + 0.4 * uDissolve, fract(vR * 7.31 + floor(uTime * 2.5) * 0.618)); // 线段随机掉线
  float a = drop * uPower * uFade * uOpacity * (0.6 + 0.4 * step(0.5, fract(vW.y * 30.0 - uTime)));
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
}`;

const PART_VS = /* glsl */`
uniform float uTime, uPower, uBurst, uPartFade, uViewH; uniform vec3 uCenter;
attribute vec4 aSeed;
varying float vA;
void main(){
  float life = fract(uTime * (0.12 + aSeed.x * 0.18) + aSeed.y);
  vec3 dir = normalize(aSeed.yzw * 2.0 - 1.0 + 0.001);
  vec3 p = uCenter + dir * (0.42 + 0.12 * aSeed.z);
  float up = aSeed.w > 0.28 ? 1.0 : -0.7;               // 大多向上飘散，少量向下坠落
  p.y += up * life * (0.9 + aSeed.x * 0.9);
  p.xz += dir.xz * life * 0.25 + vec2(sin(uTime * 1.3 + aSeed.y * 40.0), cos(uTime * 1.1 + aSeed.z * 40.0)) * 0.05 * life;
  p += dir * uBurst * (0.6 + aSeed.x * 2.4) * (0.4 + life);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float worldSize = (0.01 + aSeed.z * 0.022) * (1.0 - life * 0.5);
  gl_PointSize = max(1.5, worldSize * projectionMatrix[1][1] * uViewH * 0.5 / -mv.z);
  vA = (1.0 - life) * smoothstep(0.0, 0.08, life) * (0.45 + 0.55 * uPower) * uPartFade;
}`;
const PART_FS = /* glsl */`
uniform vec3 uColor; varying float vA;
void main(){ gl_FragColor = vec4(uColor, vA); }`; // 方形像素点

const BEAM_VS = /* glsl */`
varying vec2 vUv; varying vec3 vW;
void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BEAM_FS = /* glsl */`
uniform vec3 uColor; uniform float uTime, uPower, uFade;
varying vec2 vUv; varying vec3 vW;
void main(){
  float v = vUv.y;                                   // 0 底 → 1 顶
  float body = pow(1.0 - v, 1.6) * 0.75 + 0.08;
  float stripes = 0.6 + 0.4 * step(0.5, fract(vUv.x * 24.0 + uTime * 0.4));
  float scan = 0.6 + 0.4 * step(0.5, fract(vW.y * 18.0 - uTime * 3.0));
  float a = body * stripes * scan * uPower * uFade * 0.12;
  gl_FragColor = vec4(uColor, a);
}`;

const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createResidualAI({ position, height = 1.8 }) {
  const root = new THREE.Group(); root.position.copy(position);
  const U = { uTime: { value: 0 }, uPower: { value: 1 }, uFade: { value: 1 }, uDissolve: { value: 0 }, uGlitch: { value: 0.3 }, uBurst: { value: 0 }, uPartFade: { value: 1 } };
  const mats = [];
  const tag = (m) => { m.userData.bloom = true; mats.push(m); return m; };
  const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
  const shellMat = (color, opacity, split, seed = 0) => tag(new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, vertexShader: SHELL_VS, fragmentShader: SHELL_FS,
    uniforms: { ...U, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uSplit: { value: split }, uSeed: { value: seed } } }));
  const lineMat = (color, opacity, split = 0) => tag(new THREE.ShaderMaterial({ ...add, vertexShader: LINE_VS, fragmentShader: LINE_FS,
    uniforms: { ...U, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uSplit: { value: split } } }));
  const wireGeo = (geo) => { const e = new THREE.EdgesGeometry(geo); const n = e.attributes.position.count; const r = new Float32Array(n); for (let i = 0; i < n; i += 2) r[i] = r[i + 1] = Math.random(); e.setAttribute('aRand', new THREE.BufferAttribute(r, 1)); return e; };

  // ── 主体 ──
  const main = new THREE.Group(); root.add(main);
  const shellGeo = new THREE.IcosahedronGeometry(0.5, 4);
  const shells = [['#ff5a7a', 0.012, 1], ['#7affd0', 0, 2], ['#7a9cff', -0.012, 3]].map(([c, sp, sd]) => { // RGB 色散：三层错开叠加，重合处偏白
    const m = new THREE.Mesh(shellGeo, shellMat(new THREE.Color(c).multiplyScalar(0.75), 0.6, sp, sd)); m.renderOrder = 10; main.add(m); return m;
  });
  const wire = new THREE.LineSegments(wireGeo(new THREE.IcosahedronGeometry(0.58, 1)), lineMat(new THREE.Color('#d8f4ff').multiplyScalar(1.0), 0.5)); main.add(wire);
  const kernel = new THREE.LineSegments(wireGeo(new THREE.OctahedronGeometry(0.24, 0)), lineMat(new THREE.Color('#ffffff').multiplyScalar(1.3), 0.8)); main.add(kernel);
  const coreMat = tag(new THREE.ShaderMaterial({ ...add, vertexShader: SHELL_VS, fragmentShader: /* glsl */`
    uniform vec3 uColor; uniform float uTime, uPower, uFade; varying vec3 vN, vV, vW, vL;
    void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uColor, pow(f, 1.5) * uPower * uFade); }`,
    uniforms: { ...U, uColor: { value: new THREE.Color('#eaffff').multiplyScalar(1.6) }, uSplit: { value: 0 } } }));
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.11, 32, 16), coreMat); main.add(core);
  // 光晕贴片
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cx = cv.getContext('2d');
  const gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(220,250,255,1)'); gr.addColorStop(0.25, 'rgba(160,220,255,0.35)'); gr.addColorStop(1, 'rgba(120,180,255,0)');
  cx.fillStyle = gr; cx.fillRect(0, 0, 128, 128);
  const haloMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), ...add, color: new THREE.Color(0.35, 0.45, 0.55) }); haloMat.userData.bloom = true;
  const halo = new THREE.Sprite(haloMat); halo.scale.setScalar(0.75); main.add(halo);
  // “视线”：一条朝向镜头的横向光条，偶尔眨动 / 掉线
  const eyeMat = tag(new THREE.MeshBasicMaterial({ ...add, color: new THREE.Color('#eaffff').multiplyScalar(1.6), side: THREE.DoubleSide }));
  const eye = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.035), eyeMat); eye.position.y = 0.04; main.add(eye);
  const eye2 = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.02), eyeMat); eye2.position.set(0.24, 0.04, 0); main.add(eye2); // 断开的一截
  // 电量环：暗淡整圈 + 约 3% 的亮弧（闪烁）
  const ringTrack = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.78, 96), tag(new THREE.MeshBasicMaterial({ ...add, color: new THREE.Color('#9fd8ff'), opacity: 0.2, side: THREE.DoubleSide })));
  const ringLow = new THREE.Mesh(new THREE.RingGeometry(0.69, 0.83, 16, 1, Math.PI * 0.5, Math.PI * 2 * 0.03), tag(new THREE.MeshBasicMaterial({ ...add, color: new THREE.Color('#ff8a6b').multiplyScalar(2.2), opacity: 1, side: THREE.DoubleSide })));
  const ticks = new THREE.Group();
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; const t = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.05), ringTrack.material); t.position.set(Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0); t.rotation.z = a + Math.PI / 2; ticks.add(t); }
  const ring = new THREE.Group(); ring.add(ringTrack, ringLow, ticks); ring.rotation.x = -Math.PI / 2 + 0.25; ring.position.y = -0.62; main.add(ring);

  // ── 残影：3 个滞后的副本 ──
  const ghosts = [0.28, 0.16, 0.08].map((op, k) => {
    const gg = new THREE.Group();
    gg.add(new THREE.Mesh(shellGeo, shellMat(new THREE.Color('#bfeaff').multiplyScalar(0.7), op, 0, 10 + k)));
    gg.add(new THREE.LineSegments(wire.geometry, lineMat(new THREE.Color('#bfeaff').multiplyScalar(0.9), op * 0.8)));
    root.add(gg); return gg;
  });

  // ── 剥落粒子 ──
  const N = 300, seeds = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) seeds[i] = Math.random();
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); pg.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const partMat = tag(new THREE.ShaderMaterial({ ...add, vertexShader: PART_VS, fragmentShader: PART_FS, uniforms: { ...U, uViewH: { value: 576 }, uCenter: { value: new THREE.Vector3(0, height, 0) }, uColor: { value: new THREE.Color('#c8f2ff').multiplyScalar(0.9) } } }));
  const parts = new THREE.Points(pg, partMat); parts.frustumCulled = false; root.add(parts);

  // ── 地面投影仪（实体设备，AI 消失后留下熄灭的空壳）+ 投影光束 ──
  const dev = new THREE.Group(); root.add(dev);
  const metal = new THREE.MeshStandardMaterial({ color: '#3a3646', roughness: 0.5, metalness: 0.2 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 0.12, 48), metal); base.position.y = 0.06; base.castShadow = base.receiveShadow = true; dev.add(base);
  const lensMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fd8ff').multiplyScalar(1.2) }); lensMat.userData.bloom = true;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 32), lensMat); lens.position.y = 0.13; dev.add(lens);
  const devRingMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#9fd8ff').multiplyScalar(0.6) }); devRingMat.userData.bloom = true;
  const devRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.015, 8, 64), devRingMat); devRing.rotation.x = Math.PI / 2; devRing.position.y = 0.125; dev.add(devRing);
  const beamH = height - 0.35;
  const beamMat = tag(new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide, vertexShader: BEAM_VS, fragmentShader: BEAM_FS, uniforms: { ...U, uColor: { value: new THREE.Color('#9fd8ff').multiplyScalar(1.3) } } }));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.15, beamH, 48, 1, true), beamMat); beam.position.y = 0.14 + beamH / 2; root.add(beam);

  const light = new THREE.PointLight('#bfe6ff', 3, 5, 2); root.add(light);

  // ── 动画 ──
  const H = height;
  // 位置 = 缓慢漂浮 + 偶发“跳帧”（信号丢失时整体横移一下）；残影取过去时刻的位置，跳帧后会明显拖在后面
  const jump = (t) => { const k = Math.floor(t * 0.9); return hash(k * 1.37 + 2.0) > 0.45 ? (hash(k * 3.1) - 0.5) * 0.5 : 0; };
  const bob = (t, v) => v.set(Math.sin(t * 0.55) * 0.12 + Math.sin(t * 1.7) * 0.02 + jump(t), H + Math.sin(t * 0.8) * 0.14, Math.cos(t * 0.45) * 0.06);
  let fade = null; // { t0, dur, resolve }
  let gone = false, forced = null; // forced：调试用固定消散进度
  const tmp = new THREE.Vector3();

  function power(t, f) {
    let p = 0.72 + 0.16 * Math.sin(t * 1.3) * Math.sin(t * 0.71);
    if (Math.sin(t * 0.43 + 1.0) > 0.9) p *= 0.3;                          // 低压：周期性整体变暗
    if (hash(Math.floor(t * 12)) > 0.93 - 0.35 * f) p = 0.04;              // 掉电：偶发全黑一帧
    if (hash(Math.floor(t * 23) + 3.0) > 0.82 - 0.3 * f) p *= 0.55;        // 抖动
    return p;
  }

  function update(t, now = t) {
    let f = 0;
    if (fade) { f = Math.min(1, (now - fade.t0) / fade.dur); }
    if (forced !== null) f = forced;
    U.uTime.value = t;
    U.uPower.value = gone ? 0 : power(t, f);
    U.uGlitch.value = Math.min(1, (hash(Math.floor(t * 4.0) + 9.0) > 0.78 ? 1 : 0.28) + f * 0.8);
    U.uFade.value = 1 - smooth(0.4, 1.0, f);
    U.uDissolve.value = smooth(0.15, 0.95, f);
    U.uBurst.value = smooth(0.3, 1.0, f);
    U.uPartFade.value = 1 - smooth(0.75, 1.0, f);
    bob(t, main.position);
    main.rotation.y = t * 0.25; kernel.rotation.set(t * 0.9, t * 0.6, 0);
    ring.rotation.z = -t * 0.15;
    { const cam = U.cam; if (cam) { const wp = main.getWorldPosition(tmp); const q = new THREE.Vector3().subVectors(cam.position, wp); const ang = Math.atan2(q.x, q.z) - main.rotation.y; eye.rotation.y = eye2.rotation.y = ang; eye.position.set(Math.sin(ang) * 0.52, 0.04, Math.cos(ang) * 0.52); eye2.position.copy(eye.position).add(new THREE.Vector3(Math.cos(ang) * 0.26, 0, -Math.sin(ang) * 0.26)); } }
    const blink = (hash(Math.floor(t * 3)) > 0.85 ? 0.15 : 1) * (Math.sin(t * 0.9) > 0.96 ? 0.1 : 1);
    eye.scale.y = blink; eyeMat.opacity = U.uPower.value * U.uFade.value;
    ringLow.material.opacity = (Math.floor(t * 2.2) % 2 ? 1 : 0.25) * U.uFade.value;    // 低电量提示：慢速闪烁
    ringTrack.material.opacity = 0.12 * U.uPower.value * U.uFade.value;
    haloMat.opacity = U.uPower.value * U.uFade.value;
    ghosts.forEach((gg, k) => { const lt = t - [0.22, 0.48, 0.8][k]; bob(lt, gg.position); gg.position.x += (k + 1) * 0.04 * Math.sin(t * 2.0 + k); gg.rotation.y = lt * 0.25; });
    partMat.uniforms.uCenter.value.copy(main.position);
    light.position.copy(main.position); light.intensity = 3 * U.uPower.value * U.uFade.value;
    const dl = gone ? 0 : 0.4 + 0.6 * U.uPower.value * (1 - f);
    lensMat.color.set('#9fd8ff').multiplyScalar(1.2 * dl); devRingMat.color.set('#9fd8ff').multiplyScalar(0.6 * dl);
    if (fade && f >= 1 && !gone) {
      gone = true; [main, beam, parts, light, ...ghosts].forEach((o) => { o.visible = false; });
      fade.resolve();
    }
  }

  return {
    group: root, update,
    get gone() { return gone; },
    debugInfo: () => ({ power: U.uPower.value, fade: U.uFade.value, vis: main.visible, f: fade ? 1 : 0, pos: main.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(2)) }),
    fadeOut(now, dur = 2.6) { return new Promise((resolve) => { fade = { t0: now, dur, resolve }; }); },
    kill() { fade = { t0: -1e9, dur: 1, resolve: () => {} }; update(0, 0); },
    setFadeProgress(v) { forced = v; },
    setCamera(c) { U.cam = c; },
    setViewHeight(h) { partMat.uniforms.uViewH.value = h; },
    focus: () => main.getWorldPosition(new THREE.Vector3()),
    setTethered(v) { dev.visible = beam.visible = v; }, // 带路时离开地面装置自由飘（系统 UI 工作流加）
  };
}
