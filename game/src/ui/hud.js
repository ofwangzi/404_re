import * as THREE from 'three';
import { h } from './dom.js';
import { VISITS_TEXT } from '../data/prologue.js';
import { getSettings } from '../sys/settings.js';

// 房间 HUD：黑暗遮罩、对白气泡（跟随 3D 位置）、[E] 推门提示、过曝白屏、操作提示、SUCCESSFUL VISITS（待定）
const HOLD = new URLSearchParams(location.search).has('hold'); // 调试：气泡不消失（无头截图虚拟时钟会跳）
export function createHud(camera) {
  const v = new THREE.Vector3();
  const toScreen = (p) => { v.copy(p).project(camera); return [(v.x * 0.5 + 0.5) * innerWidth, (-v.y * 0.5 + 0.5) * innerHeight, v.z < 1]; };
  const dark = h('div', { id: 'room-dark' }); document.body.append(dark);
  const white = h('div', { id: 'whiteout' }); document.body.append(white);
  const live = new Set(); let promptEl = null, promptPos = null, hint = null; const done = new Set();
  let darkOn = 0, darkFrom = 0, darkTo = 0, darkT0 = 0, darkDur = 0;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ms = (line) => line.ms ?? Math.max(1400, 900 + [...line.text].length * 160) * ({ slow: 1.35, normal: 1, fast: 0.8, instant: 0.7 }[getSettings().text_speed] || 1);
  const api = {
    sleep,
    // 黑暗：全黑，只有出生圆环附近一圈被照亮（中心跟随出生圆环的屏幕位置）
    dark(on, dur = 0) { darkFrom = darkOn; darkTo = on ? 1 : 0; darkT0 = performance.now(); darkDur = dur * 1000; if (!dur) darkOn = darkTo; },
    bubble(line, pos, { wait = false } = {}) {
      const el = h('div', { class: `bubble ${line.who || 'ai'}` }, [line.name && line.who !== 'human' ? h('span', { class: 'who' }, line.name) : null, line.text]);
      document.body.append(el); const b = { el, pos }; live.add(b); api.tick();
      const life = HOLD ? 1e9 : ms(line);
      return new Promise((res) => { setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); live.delete(b); if (!wait) res(); }, 400); if (wait) setTimeout(res, 450); }, life); if (!wait) res(); });
    },
    prompt(html, pos) {
      if (!html) { promptEl?.remove(); promptEl = null; return; }
      if (!promptEl) { promptEl = h('div', { class: 'e-prompt' }); document.body.append(promptEl); }
      if (promptEl.innerHTML !== html) promptEl.innerHTML = html; promptPos = pos;
    },
    whiteout(k) { white.style.opacity = String(k); },
    fadeWhite(dur = 1.5) { white.style.transition = `opacity ${dur}s ease-out`; white.style.opacity = '0'; setTimeout(() => { white.style.transition = ''; }, dur * 1000 + 50); },
    ctlHint() { // 老网页提示框：完成一次移动和一次跳跃后淡出（策划补充）
      if (hint || done.has('hint')) return; hint = h('div', { class: 'ctl-hint' }, 'WASD 移动　Space 跳跃　拖动鼠标 转动视角　Esc 菜单'); document.body.append(hint);
    },
    ctlProgress(kind) { done.add(kind); if (hint && done.has('move') && done.has('jump')) { hint.classList.add('hide'); done.add('hint'); setTimeout(() => { hint?.remove(); hint = null; }, 900); } },
    visits() { const el = h('div', { class: 'visits' }, VISITS_TEXT); document.body.append(el); setTimeout(() => el.remove(), 800); },
    clear() { live.forEach((b) => b.el.remove()); live.clear(); api.prompt(null); hint?.remove(); hint = null; },
    resize() {},
    tick() {
      if (darkDur) { const k = Math.min(1, (performance.now() - darkT0) / darkDur); darkOn = darkFrom + (darkTo - darkFrom) * k; if (k >= 1) darkDur = 0; }
      if (darkOn > 0.001) {
        const [x, y] = toScreen(new THREE.Vector3(-0.5, 1.2, 1.5)), [x2, y2] = toScreen(new THREE.Vector3(-0.5 + 3.6, 1.2, 1.5)), r = Math.max(innerHeight * 0.3, Math.hypot(x2 - x, y2 - y)); // 半径按世界 3.6m 算：近景机位下乱码团和 AI 都在亮区里
        dark.style.opacity = String(darkOn);
        dark.style.background = `radial-gradient(circle at ${x}px ${y}px, rgba(0,0,0,0) 0, rgba(0,0,0,.25) ${r * 0.45}px, rgba(0,0,0,.97) ${r}px)`;
      } else dark.style.opacity = '0';
      for (const b of live) { const [x, y, ok] = toScreen(b.pos()); b.el.style.left = x + 'px'; b.el.style.top = y + 'px'; b.el.style.display = ok ? '' : 'none'; }
      if (promptEl && promptPos) { const [x, y] = toScreen(promptPos()); promptEl.style.left = x + 'px'; promptEl.style.top = y + 'px'; }
    },
  };
  return api;
}
