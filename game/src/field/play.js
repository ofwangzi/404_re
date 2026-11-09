import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { collide, floorY, SPOTS } from './layout.js';
import { MOVE_SPEED, substeps } from '../motion.js';
import { anchorOf, apply, checkpointOf, crowdTick, freshQuest, loopText, nearest, normalizeQuest, npcPose, scoreOf } from './quest.js';
import { createCast } from './actors.js';
import { buildField } from './world.js';
import './field.css';

const SAVE_KEY = 'grey_ink_404.ch1';
const readSave = () => { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { return null; } };
const writeSave = (data) => localStorage.setItem(SAVE_KEY, JSON.stringify({ ...data, updated_at: new Date().toISOString() }));

export function mountField({ scene, camera, params, heroGroup = null, fromPortal = false, initialQuest = null, onSave = null }) {
  const world = buildField();
  scene.add(world.group);
  const cast = createCast(world.group, world.ball);
  const hero = heroGroup || new THREE.Group();
  if (!heroGroup) {
    const body = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.7, 0.3, 2, 0.08), new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.8 }));
    body.position.y = 0.95; body.castShadow = true; hero.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), new THREE.MeshStandardMaterial({ color: '#e4d2c2', roughness: 0.7 }));
    head.position.y = 1.5; hero.add(head); scene.add(hero);
  }

  const ui = document.createElement('div'); ui.id = 'ch1';
  ui.innerHTML = `<div id="ch1-obj" class="ctl-hint"></div><div id="ch1-items" class="ctl-hint"></div><div id="ch1-dlg" class="ctl-hint" hidden><div id="ch1-who"></div><div id="ch1-text"></div><div id="ch1-next">点击 / 空格 继续</div><div id="ch1-choices"></div></div><form id="ch1-pass" class="ctl-hint" hidden><div class="mono">THE LAST SECOND</div><input id="ch1-pass-in" class="in" maxlength="8" autocomplete="off" inputmode="numeric"/><button class="bt bt-main" type="submit">确认</button></form><div id="ch1-card" class="ctl-hint" hidden></div><div id="ch1-help" class="ctl-hint">WASD 移动　拖动鼠标 转动视角　E 调查</div><div id="ch1-use" class="e-prompt" hidden><kbd>E</kbd>调查</div><div id="ch1-pad"><button class="bt bt-sm" data-k="KeyW" type="button">前</button><button class="bt bt-sm" data-k="KeyA" type="button">左</button><button class="bt bt-sm" data-k="KeyS" type="button">后</button><button class="bt bt-sm" data-k="KeyD" type="button">右</button><button class="bt bt-sm" data-k="KeyE" type="button">调查</button></div>`;
  document.body.append(ui);
  const objEl = ui.querySelector('#ch1-obj'), itemEl = ui.querySelector('#ch1-items'), dlg = ui.querySelector('#ch1-dlg');
  const whoEl = ui.querySelector('#ch1-who'), textEl = ui.querySelector('#ch1-text'), choicesEl = ui.querySelector('#ch1-choices');
  const pass = ui.querySelector('#ch1-pass'), card = ui.querySelector('#ch1-card');

  let quest = normalizeQuest(initialQuest || (params.get('fresh') ? null : readSave()?.ch1));
  if (params.get('fresh')) localStorage.removeItem(SAVE_KEY);
  let lines = [], lineAt = 0, choices = null, modal = null, busy = false, shownScore = scoreOf(quest);
  let pressure = 0, idle = 0, lastYaw = null, yawStamp = 0, sniperAsked = false;
  const keys = new Set();
  let camYaw = Math.PI, pitch = 0.35, dragging = null;
  const pos = anchorOf(quest);
  hero.position.set(pos.x, floorY(pos.x, pos.z), pos.z);

  const save = () => { const payload = { checkpoint: checkpointOf(quest), ch1: quest }; if (onSave) onSave(payload); else writeSave(payload); };
  const refresh = () => {
    objEl.textContent = apply(quest, { type: 'noop' }).objective;
    itemEl.textContent = apply(quest, { type: 'noop' }).items.join('   ');
    world.setScore(shownScore, false);
    world.setLoop(loopText(quest));
    world.setMood(quest.ending);
    world.setInk(!!quest.inkSeen);
    const on = quest.crowdOn ? Object.values(quest.speakers).filter(Boolean).length : 0;
    world.setCrowd(on * 8, hero.position.x, hero.position.z);
  };
  function present(result, fromFx = false) {
    quest = result.quest;
    if (!fromFx) shownScore = result.fx?.includes('truth') ? { home: 0, away: 1, time: '00:01', sub: '' } : scoreOf(quest);
    lines = result.lines || []; lineAt = 0; choices = null; modal = result.modal || null; busy = lines.length > 0 || !!modal;
    save(); refresh(); showLine();
  }
  function showLine() {
    choicesEl.innerHTML = ''; pass.hidden = true; card.hidden = true;
    if (lineAt < lines.length) {
      const line = lines[lineAt];
      dlg.hidden = false; whoEl.textContent = line.name || ''; textEl.textContent = line.text;
      if (line.fx === 'score_over') shownScore = { home: 0, away: 1, time: '00:00', sub: 'GAME OVER' };
      if (line.fx === 'score_thanks') shownScore = scoreOf(quest);
      if (line.fx === 'ink') world.setInk(true);
      world.setScore(shownScore, false); return;
    }
    if (choices) {
      dlg.hidden = false; whoEl.textContent = ''; textEl.textContent = '';
      choices.options.forEach((label, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'bt'; b.textContent = `${i + 1}  ${label}`;
        b.onclick = () => presentFixed(apply(quest, { type: 'choose', id: choices.id, index: i }));
        choicesEl.append(b);
      });
      return;
    }
    if (modal?.type === 'password') { dlg.hidden = true; pass.hidden = false; ui.querySelector('#ch1-pass-in').focus(); return; }
    if (modal?.type === 'chapter2') {
      dlg.hidden = true; card.hidden = false;
      card.textContent = '第二章《送不到的订单》还没有实装。\n断桥没有做。\nPASS_TOKEN_01 已在存档里。\n点此收起。';
      return;
    }
    dlg.hidden = true; busy = false; shownScore = scoreOf(quest); world.setScore(shownScore, false);
  }
  function advance() {
    if (!busy) return;
    if (lineAt < lines.length - 1) { lineAt++; showLine(); return; }
    if (lineAt === lines.length - 1 && lines.length) {
      const pending = modal; const pendingChoices = choices;
      lineAt++;
      if (!pendingChoices && !pending) { busy = false; dlg.hidden = true; shownScore = scoreOf(quest); refresh(); return; }
      showLine();
    }
  }
  // choices are attached by present() via result. The showLine reads `choices` but present sets choices null.
  // Fix: keep result choices on the closure when lines finish. Store them in present.
  let queuedChoices = null, queuedModal = null;
  const presentFixed = (result) => {
    quest = result.quest;
    shownScore = result.fx?.includes('truth') ? { home: 0, away: 1, time: '00:01', sub: '' } : scoreOf(quest);
    lines = result.lines || []; lineAt = 0; queuedChoices = result.choices; queuedModal = result.modal; choices = null; modal = null;
    busy = lines.length > 0 || !!queuedChoices || !!queuedModal;
    save(); world.setMood(quest.ending); world.setLoop(loopText(quest)); world.setInk(!!quest.inkSeen);
    if (!lines.length) { choices = queuedChoices; modal = queuedModal; }
    objEl.textContent = result.objective; itemEl.textContent = result.items.join('   ');
    showLine();
  };
  function advanceFixed() {
    if (pass.hidden === false || card.hidden === false) return;
    if (lineAt < lines.length - 1) { lineAt++; showLine(); return; }
    if (lines.length && lineAt === lines.length - 1) {
      lineAt++;
      choices = queuedChoices; modal = queuedModal;
      showLine();
      return;
    }
  }
  dlg.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; advanceFixed(); });
  card.addEventListener('pointerdown', () => { card.hidden = true; busy = false; });
  pass.addEventListener('submit', (e) => { e.preventDefault(); presentFixed(apply(quest, { type: 'password', text: ui.querySelector('#ch1-pass-in').value })); });
  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') { if (e.key === 'Enter') return; return; }
    keys.add(e.code);
    if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (choices) return; advanceFixed(); }
    if (e.code === 'KeyE') use();
    const n = parseInt(e.key, 10);
    if (choices && n >= 1 && n <= choices.options.length) presentFixed(apply(quest, { type: 'choose', id: choices.id, index: n - 1 }));
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  ui.querySelectorAll('#ch1-pad button').forEach((b) => {
    const down = (ev) => { ev.preventDefault(); keys.add(b.dataset.k); if (b.dataset.k === 'KeyE') use(); };
    b.addEventListener('pointerdown', down); b.addEventListener('pointerup', () => keys.delete(b.dataset.k));
    b.addEventListener('pointerleave', () => keys.delete(b.dataset.k));
  });
  const canvas = document.getElementById('gl');
  canvas.addEventListener('pointerdown', (e) => { if (e.target !== canvas || busy) return; dragging = { x: e.clientX, y: e.clientY, yaw: camYaw, pitch }; });
  addEventListener('pointerup', () => { dragging = null; });
  addEventListener('pointermove', (e) => {
    if (!dragging) return;
    camYaw = dragging.yaw - (e.clientX - dragging.x) * 0.005;
    pitch = Math.max(0.15, Math.min(1.05, dragging.pitch + (e.clientY - dragging.y) * 0.003));
  });

  function opts() { return { blockEast: quest.crowdOn && !quest.whistle && quest.speakers.east, exitOpen: quest.ending === 'truth' }; }
  function use() {
    if (busy) return;
    const hit = nearest(quest, hero.position.x, hero.position.y, hero.position.z);
    if (!hit) return;
    const result = apply(quest, { type: 'use', id: hit.id });
    if (result.lines.length || result.choices || result.modal || result.quest.step !== quest.step) presentFixed(result);
  }
  if (params.get('at') === 'neil') { hero.position.set(50, 0, 10); camYaw = Math.atan2(58.5 - 50, -6.2 - 10); }
  if (params.get('at') === 'tower') { hero.position.set(0, 0, -88); camYaw = Math.PI; pitch = 0.05; }
  if (params.get('at') === 'stand') { hero.position.set(-68, 7.5, 4); camYaw = Math.PI / 2; pitch = 0.2; }
  const shot = params.get('view') || params.get('at') || params.get('clip') || params.get('skip');
  if (shot) {
    quest.bootSeen = true;
    objEl.textContent = apply(quest, { type: 'noop' }).objective;
    itemEl.textContent = apply(quest, { type: 'noop' }).items.join('   ');
    world.setScore(shownScore, false); world.setLoop(loopText(quest)); world.setMood(quest.ending); save();
  }
  const npcFail = (slot) => (error) => console.warn('[npc] 保持占位', slot, error?.message || error);
  if (params.get('who') === 'sniper' || params.get('at') === 'stand') {
    cast.loadSniper().then(() => {
      if (params.get('clip')) cast.focus('sniper', params.get('clip'), parseFloat(params.get('t') || '0.45'));
    }).catch(npcFail('sniper'));
  }
  let sniperLoaded = false, blink = 0, frames = 0, fps = 0, fpsT = performance.now();
  const view = params.get('view');
  const VIEWS = {
    overview: { pos: [78, 54, 104], look: [0, 0, -12], fov: 42, fog: [160, 520] },
    top: { pos: [4, 248, -8], look: [4, 0, -8], fov: 52, fog: [600, 1400], near: 40, far: 520 },
    front: { pos: [0, 7.5, 132], look: [0, 3.2, 36], fov: 32, fog: [24, 340] },
    west: { pos: [-18, 5.5, 22], look: [-64, 4.5, 0], fov: 36, fog: [8, 90] },
    back: { pos: [0, 12, -142], look: [0, 6, -60], fov: 28, fog: [30, 360] },
    east: { pos: [80, 2.6, 48], look: [68, 1.8, 30], fov: 42, fog: [4, 70] },
    crew: { pos: [11, 1.7, 114.2], look: [17.5, 1.15, 109], fov: 28, fog: [8, 40] },
    sideline: { pos: [-16, 2.8, 54], look: [-30, 1.05, 46], fov: 30, fog: [10, 70] },
    plan: { pos: [0, 188, 6], look: [0, 0, -8], fov: 28, fog: [200, 520] },
    gate: { pos: [0, 2.4, 128], look: [0, 2.2, 90], fov: 42, fog: [40, 220] },
    court: { pos: [88, 3.2, 16], look: [60, 1.2, -2], fov: 40, fog: [30, 180] },
    stand: { pos: [-20, 4.2, 24], look: [-62, 6, 0], fov: 40, fog: [20, 160] },
    tower: { pos: [0, 2.4, -78], look: [0, 8, -108], fov: 40, fog: [20, 180] },
    ink: { pos: [50.5, 1.45, 2.2], look: [45.6, 0.08, -2], fov: 38, fog: [6, 28] },
  };
  const fixed = VIEWS[view] || null;
  if (fixed?.fog) { scene.fog.near = fixed.fog[0]; scene.fog.far = fixed.fog[1]; }
  if (fixed?.near) camera.near = fixed.near;
  if (fixed?.far) camera.far = fixed.far;
  if (fixed?.near || fixed?.far) camera.updateProjectionMatrix();
  if (!fixed) cast.loadNeil().then(() => {
    if (params.get('clip') && params.get('who') !== 'sniper') cast.focus('neil', params.get('clip'), parseFloat(params.get('t') || '0.45'));
  }).catch(npcFail('neil'));

  let inField = true;
  let lastSpeed = 0;
  function enterField() { inField = true; }
  if (fixed) {
    ui.style.display = 'none';
    hero.visible = false;
    world.group.traverse((o) => { if (o.userData?.placeholder) o.visible = false; });
  }
  function tick(dt) {
    frames++; const now = performance.now(); if (now - fpsT > 1000) { fps = frames / ((now - fpsT) / 1000); frames = 0; fpsT = now; }
    blink += dt;
    if (!busy) {
      let ix = 0, iz = 0;
      if (keys.has('KeyW')) iz += 1; if (keys.has('KeyS')) iz -= 1; if (keys.has('KeyD')) ix += 1; if (keys.has('KeyA')) ix -= 1;
      const lx = Math.sin(camYaw), lz = Math.cos(camYaw), rx = -lz, rz = lx;
      let dx = 0, dz = 0, speed = 0;
      if (ix || iz) {
        const len = Math.hypot(ix, iz); dx = (lx * iz + rx * ix) / len; dz = (lz * iz + rz * ix) / len; speed = MOVE_SPEED; lastSpeed = speed;
        const sub = substeps(dt);
        let step = { x: hero.position.x, z: hero.position.z, y: hero.position.y };
        for (let i = 0; i < sub.n; i++) step = collide(step.x, step.z, dx * speed * sub.h, dz * speed * sub.h, opts());
        hero.position.set(step.x, step.y, step.z);
        hero.rotation.y = Math.atan2(dx, dz);
        idle = 0;
      } else { lastSpeed = 0; idle += dt; }
      if (quest.step === 'vent' && !quest.ventHeard && hero.position.z < -60 && hero.position.y > 2) presentFixed(apply(quest, { type: 'vent' }));
      if (quest.step === 'vent' && Math.hypot(hero.position.x - SPOTS.control.x, hero.position.z - SPOTS.control.z) < 3.2 && Math.abs(hero.position.y) < 1.2) presentFixed(apply(quest, { type: 'arrive', id: 'control' }));
      if (quest.crowdOn && Object.values(quest.speakers).some(Boolean)) {
        if (lastYaw != null && Math.abs(Math.atan2(Math.sin(camYaw - lastYaw), Math.cos(camYaw - lastYaw))) > 0.9 && now - yawStamp < 500) {
          const c = crowdTick(pressure, { looked: true }); pressure = c.pressure;
          if (c.reset) { hero.position.set(64, 0, 8); textEl.textContent = '无脸观众近了一排。回到场边。'; dlg.hidden = false; }
        }
        const c2 = crowdTick(pressure, { idleSec: idle });
        if (c2.reset && idle >= 5) { pressure = 0; idle = 0; hero.position.set(64, 0, 8); }
        lastYaw = camYaw; yawStamp = now;
      }
      if (!sniperLoaded && (hero.position.x < -30 || quest.sniperMet)) { sniperLoaded = true; cast.loadSniper().catch(npcFail('sniper')); }
    }
    cast.update(dt, npcPose(quest));
    world.group.userData.dress?.tick?.(dt);
    const blinkOn = Math.sin(blink * 3) > 0;
    if (blinkOn !== api._blink) { api._blink = blinkOn; world.setScore(shownScore, blinkOn); }
    const hit = busy ? null : nearest(quest, hero.position.x, hero.position.y, hero.position.z);
    const useEl = ui.querySelector('#ch1-use');
    ui.querySelector('#ch1-help').textContent = 'WASD 移动　拖动鼠标 转动视角　E 调查';
    if (hit && !busy) { useEl.hidden = false; useEl.innerHTML = `<kbd>E</kbd>${hit.label}`; }
    else useEl.hidden = true;
    if (fixed) {
      if (fixed.fov && camera.fov !== fixed.fov) { camera.fov = fixed.fov; camera.updateProjectionMatrix(); }
      camera.position.set(...fixed.pos); camera.lookAt(...fixed.look); return;
    }
    const clipWho = params.get('who') || 'neil';
    const clipRig = params.get('clip') ? cast.rig(clipWho) : null;
    if (clipRig) {
      const p = clipRig.holder.position;
      camera.position.set(p.x + 1.8, p.y + 1.2, p.z + 3.1);
      camera.lookAt(p.x, p.y + 0.9, p.z);
      scene.fog.near = 30; scene.fog.far = 70;
      return;
    }
    const below = hero.position.y < -1;
    const dist = below ? 5.5 : hero.position.y > 3 ? 7 : 9;
    const height = below ? 1.6 : hero.position.y > 3 ? 2.4 : 4.2;
    const look = new THREE.Vector3(hero.position.x, hero.position.y + 1.5 + (0.45 - pitch) * (below ? 2 : 8), hero.position.z);
    const back = new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw));
    let cx = look.x - back.x * dist, cy = hero.position.y + height, cz = look.z - back.z * dist;
    if (below) { cx = Math.min(32, Math.max(18.2, cx)); cz = Math.min(-75.2, Math.max(-85.2, cz)); cy = Math.min(-0.35, cy); }
    camera.position.set(cx, cy, cz);
    camera.lookAt(look);
  }
  const api = {
    tick, quest: () => quest, fps: () => fps, report: () => cast.report, hero, speed: () => lastSpeed, present: presentFixed, phase: () => (inField ? 'field' : 'prologue'), enterField, focus: (slot, clip, ratio) => cast.focus(slot, clip, ratio), ready: world.ready, views: Object.keys(VIEWS),
    tex: () => Object.fromEntries(Object.entries(world.materials).map(([k, m]) => [k, {
      map: m.map?.userData?.path || null, image: !!m.map?.image, colorSpace: m.map?.colorSpace || null,
      wrap: m.map?.wrapS ?? null, repeat: m.map ? [m.map.repeat.x, m.map.repeat.y] : null,
      rough: +m.roughness.toFixed(2), metal: +m.metalness.toFixed(2),
    }])),
    ink: () => {
      const out = [];
      world.group.traverse((o) => {
        if (o.material?.userData?.slot !== 'ink') return;
        out.push({ path: o.material.map?.userData?.path || null, image: !!o.material.map?.image, transparent: o.material.transparent, depthWrite: o.material.depthWrite, w: o.geometry.parameters?.width });
      });
      return out;
    },
  };
  if (params.get('ui') === 'choice') {
    let q = freshQuest();
    let last = null;
    for (const a of [{ type: 'boot' }, { id: 'kezi' }, { id: 'neil' }, { id: 'kezi' }, { id: 'sniper' }, { id: 'broadcaster' }]) last = apply(q, a), q = last.quest;
    presentFixed(last);
  } else if (fromPortal && !shot && !quest.bootSeen) presentFixed(apply(quest, { type: 'boot' }));
  window.__field = api;
  return api;
}
