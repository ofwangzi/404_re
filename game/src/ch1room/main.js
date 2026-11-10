// U1-02 第一章房间运行入口（?ch1room=1）。
// 房间体量、镜头、移动/跳跃/视角数值完全抄序章初始房间（game/src/main.js），只换陈设与 NPC。
// 序章流程一行不改：本文件由 src/boot.js 在 ?ch1room=1 时独立加载。
//
// 调试参数：
//   ?open=zhang,zwhy,kezi / ?tint=niel,zhang,zwhy,kezi,all / ?niel=A|B（U1-01）
//   ?npcai=0            关掉 NPC 行为状态机（U1-02 §5.1）
//   ?npcdebug=1         状态名浮标 + 活动圈/6m/3.4m 范围（默认地上不画任何圈）
//   ?stage=1-1|1-2|1-3|1-B  直接切到「通关回房」状态（U1-02 §2.4）
//   ?fov&dist&pitch&ty&tz / ?restyaw= / ?npcyaw= / ?hero=proc 沿用序章调参习惯
import * as THREE from 'three';
import { buildCh1Room, dashedCircle } from './room.js';
import { loadNpcs } from './actors.js';
import { createCh1Ui } from './ui.js';
import { createNpcAI } from './npcAI.js';
import {
  SPAWN, SPOTS, STAGES, BOUND_R, HERO_R, CAM, MOVE, INTERACT_R, WATCH_R,
  NPCS, TINT_ALIASES, CORNER_CENTERS, CORNER_KEYS,
} from './layout.js';
import { OPENING, DOOR_EMPTY, DOOR_CH2, NEIL, ZHANG, ZWHY, KEZI } from './lines.js';
import { makeHero, HERO_FILL } from '../room/hero.js';
import { presetAppearance } from '../sys/appearance.js';
import { DEFAULT_PRESET } from '../sys/appearanceData.js';

export function startCh1Room() {
  const params = new URLSearchParams(location.search);
  document.documentElement.dataset.bg = 'none'; // index.html 默认 data-bg=hidden（序章首屏藏画布）

  // ── 调试参数 ──────────────────────────────────────────────────────────
  const camCfg = { ...CAM };
  for (const k of Object.keys(camCfg)) if (params.has(k)) camCfg[k] = parseFloat(params.get(k));
  const variant = String(params.get('niel') || 'A').toUpperCase() === 'B' ? 'B' : 'A';
  const csv = (k) => (params.get(k) || '').split(/[,，\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
  const normTint = (list) => list
    .map((k) => TINT_ALIASES[k] || k)
    .filter((k) => ['niel', 'zhang', 'zwhy', 'kezi', 'all'].includes(k));
  const npcAIEnabled = params.get('npcai') !== '0';
  const debugOn = params.get('npcdebug') === '1';
  const stageParam = String(params.get('stage') || '');
  const stage = STAGES[stageParam] ? stageParam : null;

  const rawOpen = csv('open');
  const rawTint = csv('tint');
  const openSet = new Set(['neil']);
  if (stage) STAGES[stage].open.forEach((k) => openSet.add(k));
  for (const raw of rawOpen) {
    if (raw === 'all') NPCS.forEach((n) => openSet.add(n.id));
    else if (['zhang', 'zwhy', 'kezi', 'laozhang'].includes(raw)) openSet.add(raw === 'laozhang' ? 'zhang' : raw);
  }
  // ?tint= 显式给出时优先；否则 ?stage= 自带该阶段的「回房上色」状态
  const tintList = normTint(rawTint.length ? rawTint : (stage ? STAGES[stage].tint : []));
  let doorState = tintList.includes('all') ? 'ch2' : 'empty';
  const restRaw = parseFloat(params.get('restyaw'));
  const restYaw = Number.isFinite(restRaw) ? restRaw : null;
  const faceRaw = String(params.get('npcyaw') || '').toLowerCase();
  const faceMode = ['hero', 'blend', 'camera'].includes(faceRaw) ? faceRaw : 'blend';
  // ?herocam=1：序章同款近距第三人称调试机位（只用于「游玩机位」截图，不改默认总览）
  const heroCamRaw = parseFloat(params.get('herocam'));
  const heroCamK = Number.isFinite(heroCamRaw) ? heroCamRaw : null;

  // ── 渲染器 / 场景 / 定稿机位（与序章一致）──
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new THREE.Scene();
  const VOID = '#241F38';
  scene.background = new THREE.Color(VOID);
  scene.fog = new THREE.Fog(VOID, camCfg.dist + 4, camCfg.dist + 37);

  const target = new THREE.Vector3(0, camCfg.ty, camCfg.tz);
  const camera = new THREE.PerspectiveCamera(camCfg.fov, 16 / 9, 0.1, 200);
  camera.position.copy(target).add(new THREE.Vector3(0, Math.sin(camCfg.pitch), Math.cos(camCfg.pitch)).multiplyScalar(camCfg.dist));
  camera.lookAt(target);

  // 参考图是「低多边形 + 平涂卡通光，但有明确明暗面与落地软阴影」。
  // 初始值即灰盒档，与 U1-02 验收版逐值一致（applyLighting 启动时会再设一次）。
  const hemi = new THREE.HemisphereLight('#F4F1F8', '#8E8A9E', 1.02); scene.add(hemi);
  const key = new THREE.DirectionalLight('#FFF4E8', 2.15);
  key.position.set(-16, 22, 14); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.radius = 3;
  Object.assign(key.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 60 });
  key.target.position.set(0, 0, 0); scene.add(key, key.target);
  const fill = new THREE.DirectionalLight('#EDE9FF', 0.3); fill.position.set(12, 10, -14); scene.add(fill);

  // 深化轮：冷色轮廓补光。原来只有一盏暖 fill，彩版整间紫墙紫地会糊在一起，
  // 从右后方补一层冷蓝把边缘剥出来，形成明确的冷暖对比。
  const rim = new THREE.DirectionalLight('#9FB4FF', 0); rim.position.set(9, 7, -16); scene.add(rim);
  // 局部上色时「那个角落有一束暖光回来」；all 时四盏压低，只做局部暖点。
  const cornerLights = {};
  for (const k of CORNER_KEYS) {
    const p = CORNER_CENTERS[k];
    const l = new THREE.PointLight('#FFD7A0', 0, 6.8, 1.8);
    l.position.set(p.x, 2.6, p.z);
    l.visible = false;
    scene.add(l); cornerLights[k] = l;
  }

  // 深化轮诊断 ④ / ⑩：原来只有「有/无上色」两档，且局部与整间共用同一套
  // 提亮+微暖，等于把灰盒曝光整体拉高，局部上色反而失去叙事。改成三档：
  //   gray    逐值沿用验收版，默认全灰盒画面一张不改
  //   partial 全局仍灰盒档，只给上色角落开暖点光（颜色是「局部回来」的）
  //   all     压低环境光、加冷暖分离、曝光不再冲高，门青点光由 room.js 新门组带出
  function applyLighting(tint) {
    const all = !!tint.all;
    const partial = !all && tint.corners.size > 0;

    if (!all && !partial) {
      hemi.color.set('#F4F1F8'); hemi.groundColor.set('#8E8A9E'); hemi.intensity = 1.02;
      key.color.set('#FFF4E8'); key.intensity = 2.15;
      fill.color.set('#EDE9FF'); fill.intensity = 0.3;
      rim.intensity = 0;
      renderer.toneMappingExposure = 1.06;
      CORNER_KEYS.forEach((k) => { cornerLights[k].visible = false; cornerLights[k].intensity = 0; });
      return { level: 'gray' };
    }

    if (all) {
      hemi.color.set('#FFF0DC'); hemi.groundColor.set('#5B4B7E'); hemi.intensity = 0.72;
      key.color.set('#FFD6A2'); key.intensity = 2.75;
      fill.color.set('#C9C0FF'); fill.intensity = 0.34;
      rim.color.set('#9FB4FF'); rim.intensity = 0.62;
      renderer.toneMappingExposure = 1.02;  // 原来 1.16 把紫石面冲成一片淡紫
      CORNER_KEYS.forEach((k) => {
        const l = cornerLights[k]; l.visible = true; l.intensity = 2.2; l.distance = 7;
      });
      return { level: 'all' };
    }

    // 局部上色：全局光与灰盒一致，只有对应角落亮起一束暖光
    hemi.color.set('#F4F1F8'); hemi.groundColor.set('#8E8A9E'); hemi.intensity = 1.02;
    key.color.set('#FFF4E8'); key.intensity = 2.15;
    fill.color.set('#EDE9FF'); fill.intensity = 0.3;
    rim.intensity = 0.16;
    renderer.toneMappingExposure = 1.06;
    CORNER_KEYS.forEach((k) => {
      const on = tint.corners.has(k);
      const l = cornerLights[k]; l.visible = on; l.intensity = on ? 9 : 0; l.distance = 6.8;
    });
    return { level: 'partial', corners: [...tint.corners] };
  }

  // ── 房间（729b788：只用现成贴图分层；灰盒 / 上色开关）──
  const room = buildCh1Room();
  scene.add(room.group);

  // ── 主角：沿用登记外观组件（同序章 makeHero）──
  const hero = makeHero(presetAppearance(DEFAULT_PRESET), { glb: params.get('hero') !== 'proc', fill: true });
  hero.group.position.set(SPAWN.x, 0, SPAWN.z);
  hero.group.rotation.y = 0; // 背对镜头、正对信仰尼尔
  scene.add(hero.group);
  const hp = hero.group.position;

  // ── NPC：先占位人，GLB 到位后热替换 ──
  const npcs = loadNpcs(scene, { restOverride: restYaw, faceMode });
  const ui = createCh1Ui(camera);
  ui.system(OPENING, { ms: 2600 }); // §1 两行系统字

  // 初始房间状态：?stage= / ?open= / ?tint= 都是「已经处于这个状态」，不播一次性反应
  room.setOpen([...openSet]);
  applyLighting(room.setTint(tintList));
  if (openSet.has('zhang')) {
    // 开张状态下盖布应已掀走：把 1 秒掀布动画快进掉，避免开场截图看到布在半空
    room.update(0, 1.1); room.update(0, 0.02);
  }

  // ── NPC 行为状态机（U1-02 §2）──
  const npcAI = createNpcAI({
    npcs, room, ui,
    getHero: () => ({ x: hp.x, z: hp.z }),
    options: { enabled: npcAIEnabled, stage: null, variant, open: [...openSet], tint: tintList },
  });
  if (stage) {
    npcAI.onStage(stage);                                  // 一次性回房反应 + 锚点同步
    npcAI.onOpen([...openSet], { reaction: false });       // 显式 ?open= 覆盖，不重复播反应
    npcAI.onTint(tintList, { reaction: false });
  }
  if (!npcAIEnabled) npcAI.setEnabled(false);
  ui.setDebug(debugOn);

  // ── U1-02 §5.1 调试范围圈：默认绝不出现在地上，只有 ?npcdebug=1 才画 ──
  let debugRings = null;
  const perNpcRings = {};
  let dbgSig = '', dbgAcc = 0, debugActive = debugOn;
  const ringMats = {
    watch: new THREE.MeshBasicMaterial({ color: '#66e0ef', transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    interact: new THREE.MeshBasicMaterial({ color: '#ff9f5a', transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    act: new THREE.LineDashedMaterial({ color: '#ffd166', dashSize: 0.3, gapSize: 0.2, transparent: true, opacity: 0.95, depthWrite: false }),
  };
  function activityLoop(a) {
    const pts = [];
    if (a.type === 'box') {
      pts.push([-a.dx, -a.dz], [a.dx, -a.dz], [a.dx, a.dz], [-a.dx, a.dz]);
    } else {
      const rad = a.type === 'point' ? 0.35 : a.r;
      for (let i = 0; i < 64; i++) {
        const t = i / 64 * Math.PI * 2;
        pts.push([Math.cos(t) * rad, Math.sin(t) * rad]);
      }
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 0.075, z)));
    const line = new THREE.LineLoop(geo, ringMats.act);
    line.computeLineDistances();
    return line;
  }
  function ensureDebugRings() {
    if (debugRings) return;
    debugRings = new THREE.Group(); scene.add(debugRings);
    for (const n of NPCS) {
      const g = new THREE.Group();
      g.add(dashedCircle(0, 0, WATCH_R, ringMats.watch, { n: 48, w: 0.055, y: 0.045 }));
      g.add(dashedCircle(0, 0, INTERACT_R, ringMats.interact, { n: 36, w: 0.075, y: 0.05 }));
      const act = new THREE.Group(); g.add(act);
      debugRings.add(g);
      perNpcRings[n.id] = { group: g, act };
    }
  }
  function rebuildActivity() {
    for (const n of NPCS) {
      const { act } = perNpcRings[n.id];
      act.clear();
      const a = npcAI.activity(n.id);
      if (a) act.add(activityLoop(a));
    }
  }
  function updateDebug(dt) {
    if (!debugActive) return;
    const sig = `${npcAI.stage}|${[...openSet].sort().join(',')}`;
    if (sig !== dbgSig) { dbgSig = sig; rebuildActivity(); }
    for (const n of NPCS) {
      const p = npcs.getAnchor(n.id);
      if (p && perNpcRings[n.id]) perNpcRings[n.id].group.position.set(p.x, 0, p.z);
    }
    dbgAcc += dt;
    if (dbgAcc < 0.2) return;
    dbgAcc = 0;
    const st = npcAI.states();
    ui.debug(NPCS.map((n) => {
      const p = npcs.getAnchor(n.id) || SPOTS[n.id];
      const s = st[n.id];
      const label = s.clip ? `${s.mode} · ${s.clip}` : s.mode;
      return { name: n.name, text: s.act ? `${label} (${s.act})` : label, x: p.x, y: 3.6, z: p.z };
    }));
  }
  function setDebug(on) {
    debugActive = !!on;
    if (debugActive) ensureDebugRings();
    if (debugRings) debugRings.visible = debugActive;
    ui.setDebug(debugActive);
    if (!debugActive) ui.debug([]);
  }
  if (debugOn) setDebug(true);

  // ── 可交互体：四 NPC + 灰框；emptyL / emptyR 刻意不加入 ──
  const targets = [
    ...NPCS.map((n) => ({ id: n.id, name: n.name, pos: SPOTS[n.id] })),
    { id: 'door', name: '灰框', pos: SPOTS.door },
  ];
  const targetById = Object.fromEntries(targets.map((t) => [t.id, t]));
  const isOpen = (id) => id === 'neil' || openSet.has(id);
  const promptHtml = (t) => {
    if (t.id === 'door') return '<kbd>E</kbd> 查看';
    if (t.id === 'neil') return '<kbd>E</kbd> 进入关卡';
    if (!isOpen(t.id)) return '<kbd>E</kbd> 查看';
    return t.id === 'zhang' ? '<kbd>E</kbd> 商店' : '<kbd>E</kbd> 进入关卡';
  };

  // ── 操控：数值全部同序章（sp=3.4 / vy=4.6 / g=13 / yaw ±0.75 / sens 0.004）──
  const keys = new Set();
  let camYaw = 0, drag = null, jumpY = 0, vy = 0, walkPh = 0, heroSpeed = 0, jumpStart = false;
  let interacting = false, nearest = null, t = 0;
  const canControl = () => !ui.busy && !interacting;
  const camBase = camera.position.clone().sub(target);

  addEventListener('keydown', (e) => {
    if (e.target?.tagName === 'INPUT') return;
    keys.add(e.code);
    if (!canControl()) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (jumpY === 0 && vy === 0) { vy = MOVE.jump; jumpStart = true; npcAI.onHeroJump(); }
    }
    if (e.code === 'KeyE' && nearest) { e.preventDefault(); interact(nearest); }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  canvas.addEventListener('pointerdown', (e) => { if (canControl()) drag = { x: e.clientX, y0: camYaw }; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('pointermove', (e) => {
    if (!drag || !canControl()) return;
    camYaw = THREE.MathUtils.clamp(drag.y0 - (e.clientX - drag.x) * MOVE.sens, -MOVE.yawClamp, MOVE.yawClamp);
  });

  const colliders = () => [...room.colliders, ...NPCS.map((n) => ({ x: SPOTS[n.id].x, z: SPOTS[n.id].z, r: 0.62 }))];
  function collide(x, z) {
    for (const o of colliders()) {
      const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), m = o.r + HERO_R;
      if (d < m && d > 1e-4) { x = o.x + (dx / d) * m; z = o.z + (dz / d) * m; }
    }
    const d = Math.hypot(x, z);
    if (d > BOUND_R) { x *= BOUND_R / d; z *= BOUND_R / d; }
    return [x, z];
  }
  function faceTo(dx, dz, dt) {
    const want = Math.atan2(dx, dz);
    let d = want - hero.group.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    hero.group.rotation.y += d * Math.min(1, dt * 12);
  }
  function moveHero(dt) {
    let ix = 0, iz = 0;
    if (canControl()) {
      if (keys.has('KeyD') || keys.has('ArrowRight')) ix++;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) ix--;
      if (keys.has('KeyS') || keys.has('ArrowDown')) iz++;
      if (keys.has('KeyW') || keys.has('ArrowUp')) iz--;
    }
    if (ix || iz) {
      const l = Math.hypot(ix, iz), c = Math.cos(camYaw), s = Math.sin(camYaw);
      const dx = (ix * c + iz * s) / l, dz = (-ix * s + iz * c) / l;
      [hp.x, hp.z] = collide(hp.x + dx * MOVE.speed * dt, hp.z + dz * MOVE.speed * dt);
      faceTo(dx, dz, dt); walkPh += dt * 11; heroSpeed = MOVE.speed;
    } else { walkPh = 0; heroSpeed = 0; }
    if (vy !== 0 || jumpY > 0) { vy -= MOVE.gravity * dt; jumpY = Math.max(0, jumpY + vy * dt); if (jumpY === 0) vy = 0; }
    hp.y = jumpY + (hero.kind === 'proc' ? Math.abs(Math.sin(walkPh)) * 0.05 : 0);
  }
  function applyCam() {
    camera.position.copy(target).add(camBase.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), camYaw));
    camera.lookAt(target);
    if (heroCamK) {
      const k = heroCamK || 1;
      camera.fov = 22; camera.updateProjectionMatrix();
      camera.position.set(hp.x + 2.2 * k, 2.2 * k, hp.z + 7.5 * k);
      camera.lookAt(hp.x, 1.05, hp.z);
    }
  }

  // ── 交互流程：台词（可跳过）→ 占位页；主角全程无台词 ──
  const visited = { neil: false, zhang: false, zwhy: false, kezi: false };
  const sysLine = (text) => ({ who: 'system', text });
  const npcLines = (arr) => arr.map((l) => ({ ...l, who: 'npc' }));

  async function stubPage(title, sub, rows = [], note = '占位页 · 本切片不实装关卡内流程') {
    const choice = await ui.panel({ title, sub, rows, note, cancelText: '返回房间' });
    if (!choice) return;
    await ui.panel({
      title: '进入关卡（占位）', sub: `已确认：${choice.label}。任务卡 §5.1 只做到进关入口，2D 关卡另起卡，不做转场实现。`,
      rows: [], note: '2D 关卡未实装', cancelText: '返回房间',
    });
  }

  async function interactDoor() {
    if (doorState === 'ch2') {
      await ui.play([sysLine('灰框里亮起了通往第二章的门。')]);
      await ui.panel({ title: '第二章', sub: DOOR_CH2, rows: [], note: 'door_ch2 · 下一章入口占位', cancelText: '返回房间' });
    } else {
      await ui.play([sysLine(DOOR_EMPTY)]);
    }
  }

  async function interactNpc(tg) {
    const open = isOpen(tg.id);
    if (tg.id === 'neil') {
      const V = NEIL[variant];
      await ui.play(npcLines(visited.neil ? V.before : V.first), { name: tg.name });
      visited.neil = true;
      if (!visited.neilFirstPanel) {
        visited.neilFirstPanel = true;
        await stubPage('进入 1-1', '信仰尼尔 · 主线关卡入口（占位）。',
          [{ id: '1-1', label: '1-1　进入关卡', tag: '占位' }]);
      } else {
        await stubPage('选择关卡', '尼尔 · 当前已解锁的主线关（占位）。',
          [{ id: '1-1', label: '1-1　再打一次', tag: '§7' },
            { id: '1-2', label: '1-2', tag: '未解锁', disabled: true },
            { id: '1-3', label: '1-3', tag: '未解锁', disabled: true },
            { id: '1-B', label: '1-B', tag: '未解锁', disabled: true }]);
      }
      return;
    }
    if (tg.id === 'zhang') {
      if (!open) return ui.play(npcLines(ZHANG.closed), { name: tg.name }); // §3.1
      await ui.play(npcLines(visited.zhang ? ZHANG.shop : ZHANG.open), { name: tg.name });
      visited.zhang = true;
      return stubPage('老张的摊位', '商店 / 合成占位界面（本卡只做占位按钮）。',
        [{ id: 'shop', label: '武器合成', tag: '占位' }, { id: 'buy', label: '看看货', tag: '占位' }]);
    }
    if (tg.id === 'zwhy') {
      if (!open) return ui.play(npcLines(ZWHY.closed), { name: tg.name }); // §4.1
      await ui.play(npcLines(visited.zwhy ? ZWHY.repeat : ZWHY.open), { name: tg.name });
      visited.zwhy = true;
      return stubPage('1-S1 · 限时挑战', 'zwhy 的支线入口（占位）。',
        [{ id: '1-S1', label: '1-S1　进入支线', tag: '占位' }]);
    }
    if (tg.id === 'kezi') {
      if (!open) return ui.play(npcLines(KEZI.closed), { name: tg.name }); // §5.1
      await ui.play(npcLines(visited.kezi ? KEZI.repeat : KEZI.open), { name: tg.name });
      visited.kezi = true;
      return stubPage('1-S2 · 隐藏岔路', '稞子哥的支线入口（占位）。',
        [{ id: '1-S2', label: '1-S2　进入支线', tag: '占位' }]);
    }
  }

  async function interact(tg) {
    if (!tg || interacting || ui.busy) return;
    interacting = true; keys.clear(); ui.tip(null); ui.note(null);
    const npcTalk = tg.id !== 'door';
    if (npcTalk) npcAI.talkStart(tg.id); // §2.1 talk 最高优先级：不位移、不冒气泡
    try {
      if (tg.id === 'door') await interactDoor();
      else await interactNpc(tg);
    } finally {
      if (npcTalk) npcAI.talkEnd(tg.id);
      interacting = false;
    }
  }

  // ── 每帧：最近可交互体 + 提示 / 灰框浮字（地上不画任何圈）──
  function updateTargets() {
    nearest = null; let best = Infinity;
    if (!interacting && !ui.busy) {
      for (const tg of targets) {
        const d = Math.hypot(hp.x - tg.pos.x, hp.z - tg.pos.z);
        if (d <= INTERACT_R && d < best) { best = d; nearest = tg; }
      }
    }
    if (nearest) {
      ui.tip(promptHtml(nearest), () => new THREE.Vector3(nearest.pos.x, 2.55, nearest.pos.z), { muted: !isOpen(nearest.id) && nearest.id !== 'door' });
    } else ui.tip(null);

    // §1 靠近灰框浮出一行字（与 E 提示并存；两个虚线空位永不产生提示）
    const dd = Math.hypot(hp.x - SPOTS.door.x, hp.z - SPOTS.door.z);
    if (dd <= INTERACT_R + 1.2 && !ui.busy) ui.note(doorState === 'ch2' ? '通往第二章' : DOOR_EMPTY, () => new THREE.Vector3(SPOTS.door.x, 3.9, SPOTS.door.z));
    else ui.note(null);
  }

  // ── 运行时状态切换（CDP 验收 / 调试接口）──
  function applyTint(list, { reaction = true } = {}) {
    const keys = normTint(list);
    const st = room.setTint(keys);
    applyLighting(st);
    doorState = keys.includes('all') ? 'ch2' : 'empty';
    npcAI.onTint(keys, { reaction });
    return st;
  }
  function applyOpen(list, { reaction = true } = {}) {
    openSet.clear(); openSet.add('neil');
    for (const raw of list) {
      if (raw === 'all') NPCS.forEach((n) => openSet.add(n.id));
      else if (['zhang', 'zwhy', 'kezi', 'laozhang'].includes(raw)) openSet.add(raw === 'laozhang' ? 'zhang' : raw);
    }
    room.setOpen([...openSet]);
    npcAI.onOpen([...openSet], { reaction });
    return [...openSet];
  }
  function applyStage(st) {
    if (!STAGES[st]) return null;
    const cfg = STAGES[st];
    applyOpen(cfg.open, { reaction: false });
    applyTint(cfg.tint, { reaction: false });
    npcAI.onStage(st); // 一次性回房反应在这里播，避免 ?open= 路径重复触发
    return st;
  }

  // ── 渲染循环 ──
  const _fd = new THREE.Vector3();
  function fillDir() {
    _fd.set(0, 0.55, 1).normalize().applyQuaternion(camera.quaternion);
    _fd.y += 0.18; _fd.normalize().transformDirection(camera.matrixWorldInverse);
    HERO_FILL.dir.value.copy(_fd);
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  let last = performance.now() / 1000;
  // 验收用：无头浏览器后台会暂停 / 降频 rAF，导致 60 秒连续观察的状态机冻结。
  // stepSim() 由 CDP 验收脚本手动按固定 dt 步进，正常游玩路径不会触发。
  let simPaused = false;
  const stepSim = (seconds = 1, dt = 0.05) => {
    simPaused = true;
    const n = Math.max(1, Math.round(seconds / dt));
    for (let i = 0; i < n; i++) {
      npcs.update(dt);   // 先让 mixer 算出动画骨骼
      room.update(t, dt);
      npcAI.update(dt);  // pose() 再在动画结果之上叠加转头 / 程序动作
    }
    return { aiNow: npcAI.debug.now, states: npcAI.states(), debug: npcAI.debug };
  };
  renderer.setAnimationLoop(() => {
    const now = performance.now() / 1000, rawDt = Math.min(0.25, Math.max(0, now - last)), dt = Math.min(0.05, rawDt);
    last = now; t += dt;
    moveHero(dt);
    applyCam();
    if (!simPaused) {
      npcs.update(dt);   // 先让 mixer 算出动画骨骼，npcAI 的 pose() 才能叠加转头 / 程序动作
      room.update(t, dt);
      npcAI.update(dt);
    }
    hero.animate(dt, { speed: heroSpeed, air: jumpY > 0 || vy !== 0, jumpStart });
    jumpStart = false;
    updateTargets();
    updateDebug(dt);
    ui.tick();
    fillDir();
    renderer.render(scene, camera);
  });

  // 验收用调试接口（默认不产生任何可见 UI；?npcdebug=1 才显示叠层与范围圈）
  window.__ch1 = {
    params: {
      variant, open: [...openSet], tint: tintList, doorState, cam: camCfg,
      restYaw, npcyaw: faceMode, npcai: npcAIEnabled, npcdebug: debugOn, stage,
    },
    spots: SPOTS, targets: targets.map((x) => x.id), npcs: () => npcs.report,
    hero: () => ({ x: hp.x, y: hp.y, z: hp.z }),
    tint: () => room.tint,
    textures: () => room.textures,
    texturesReady: room.texturesReady,
    // 深化轮：CDP 验收可直接读三档布光状态（gray / partial / all）
    lights: () => ({
      exposure: +renderer.toneMappingExposure.toFixed(2),
      hemi: +hemi.intensity.toFixed(2), key: +key.intensity.toFixed(2),
      fill: +fill.intensity.toFixed(2), rim: +rim.intensity.toFixed(2),
      corner: Object.fromEntries(CORNER_KEYS.map((k) => [
        k, cornerLights[k].visible ? +cornerLights[k].intensity.toFixed(1) : 0,
      ])),
    }),
    npcai: () => npcAI.states(),
    activity: (id) => npcAI.activity(id),
    stepSim,
    aiDebug: () => npcAI.debug,
    aiEnabled: () => npcAI.enabled,
    room: () => ({
      tint: { corners: [...room.tint.corners], all: room.tint.all },
      open: room.open, coverLift: room.coverLift,
      recordTime: room.recordTime, ballMode: room.ballMode,
      textures: room.textures, corridorWarnings: room.corridorWarnings,
    }),
    state: () => ({ nearest: nearest?.id || null, ui: ui.mode, interacting, variant, doorState, open: [...openSet] }),
    setTint: (list) => applyTint(list),
    setOpen: (list) => applyOpen(list),
    setStage: (st) => applyStage(st),
    setNpcAI: (on) => { npcAI.setEnabled(!!on); return npcAI.enabled; },
    setDebug,
    setRecordTime: (text) => room.setRecordTime(text),
    setVariant: (v) => npcAI.setVariant(v),
    setNpcYaw: (id, yaw) => npcs.setYaw(id, yaw),
    project: (x, y, z) => { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight]; },
    teleport: (x, z) => { const [nx, nz] = collide(x, z); hp.set(nx, 0, nz); return [nx, nz]; },
    pressE: (id) => interact(targetById[id] || nearest),
    ready: npcs.ready,
  };
  npcs.ready.then(() => console.log('[ch1room] NPC:', npcs.report));
  room.texturesReady.then((s) => console.log('[ch1room] 贴图:', s));
  console.log('[ch1room] 已启动', window.__ch1.params);
}
