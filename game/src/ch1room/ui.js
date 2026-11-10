// U1-01 第一章房间叠层 + U1-02 §1/§2.5 头顶气泡、§5.1 npcdebug 状态名。
// 开场系统字、跟随 3D 的 [E] 提示、灰框浮字、可跳过的对白条、
// 选关/商店/支线占位页、Esc 暂停。
// 主角全程无台词；不出现教学提示、箭头、任务栏（任务卡 §3 / §5.1）。
//
// 气泡按 art/reference/第一章房间/贴图分层/贴图说明.md §4：
// 九宫格边距（上 右 下 左）40 64 28 64、尾巴不拉伸、图标 56px、短句由代码渲染。
import * as THREE from 'three';
import './ch1.css';

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const TEX = (import.meta.env?.BASE_URL || './') + 'textures/ch1/ui_bubble/';
// 图标按 U1-02 §1 行 41 分配：尼尔「…」、老张开张前手柄 / 开张后「$」、
// zwhy「！」、稞子哥开放前「…」/ 开放后「！」、1-B 全员「！」。
export const BUBBLE_ICON_URL = {
  dots: TEX + 'icon_ellipsis_128.png',
  bang: TEX + 'icon_exclam_128.png',
  dollar: TEX + 'icon_dollar_128.png',
  game: TEX + 'icon_gamepad_128.png',
};

export function createCh1Ui(camera) {
  const root = document.createElement('div'); root.id = 'ch1-root';
  root.innerHTML = `
    <div class="ch1-sys ch1-hidden"></div>
    <div class="ch1-tip ch1-hidden"></div>
    <div class="ch1-note ch1-hidden"></div>
    <div class="ch1-bubble ch1-hidden"><span class="ch1-bubble-body"></span><span class="ch1-bubble-tail"></span></div>
    <div class="ch1-dlg ch1-hidden">
      <div class="ch1-dlg-who"></div>
      <div class="ch1-dlg-text"></div>
      <div class="ch1-dlg-foot"><span class="ch1-dlg-next">▸ 空格 / 点击 继续</span><span>Esc 跳过整段</span></div>
    </div>
    <div class="ch1-shade ch1-hidden">
      <div class="ch1-panel">
        <div class="ch1-panel-bar"><span class="ch1-panel-title-sm">404 — 测试场景</span><span class="ch1-panel-url">file:///chapter1/room</span><button class="ch1-panel-x" type="button">×</button></div>
        <div class="ch1-panel-body">
          <div class="ch1-panel-title"></div>
          <div class="ch1-panel-sub"></div>
          <div class="ch1-rows"></div>
        </div>
        <div class="ch1-panel-foot"><span class="ch1-panel-note"></span><button class="ch1-btn ch1-cancel" type="button">取消</button></div>
      </div>
    </div>
    <div class="ch1-pause ch1-hidden">
      <div class="ch1-pause-box">
        <div class="ch1-pause-title">已暂停</div>
        <button class="ch1-btn ch1-resume" type="button">继续</button>
        <button class="ch1-btn ch1-leave" type="button">返回主界面</button>
      </div>
    </div>
    <div class="ch1-debug ch1-hidden"></div>
    <div class="ch1-debug-labels ch1-hidden"></div>`;
  document.body.append(root);
  // CSS 里的 url() 无法解析 Vite public 目录（base: './' 时绝对路径会失效），
  // 所以在运行时把九宫格与尾巴的资源 URL 注入自定义属性。
  root.style.setProperty('--ch1-bubble-frame', `url("${TEX}bubble_frame_256x128.png")`);
  root.style.setProperty('--ch1-bubble-tail', `url("${TEX}bubble_tail_48x32.png")`);

  const $ = (s) => root.querySelector(s);
  const sysEl = $('.ch1-sys'), tipEl = $('.ch1-tip'), noteEl = $('.ch1-note');
  const bubbleEl = $('.ch1-bubble'), bubbleBody = $('.ch1-bubble-body');
  const dlg = $('.ch1-dlg'), dlgWho = $('.ch1-dlg-who'), dlgText = $('.ch1-dlg-text');
  const shade = $('.ch1-shade'), pTitle = $('.ch1-panel-title'), pSub = $('.ch1-panel-sub');
  const pRows = $('.ch1-rows'), pNote = $('.ch1-panel-note'), pCancel = $('.ch1-cancel');
  const pauseEl = $('.ch1-pause');
  const debugEl = $('.ch1-debug'), debugLabelsEl = $('.ch1-debug-labels');

  let mode = 'idle';                 // idle | dlg | panel | pause
  let skipAll = false, advance = null, resolvePanel = null, panelRows = [];
  let tipPos = null, notePos = null, bubblePos = null;
  let debugOn = false, debugLabelData = [];

  const show = (el, on) => el.classList.toggle('ch1-hidden', !on);
  const toScreen = (p) => {
    V.copy(p).project(camera);
    return [(V.x * 0.5 + 0.5) * innerWidth, (-V.y * 0.5 + 0.5) * innerHeight, V.z < 1];
  };

  // ── 开场系统字 ──
  function system(lines, { ms = 2600 } = {}) {
    sysEl.textContent = (Array.isArray(lines) ? lines.map((l) => l.text || l) : [lines]).join('\n');
    sysEl.classList.remove('ch1-fade'); show(sysEl, true);
    setTimeout(() => sysEl.classList.add('ch1-fade'), ms);
    setTimeout(() => show(sysEl, false), ms + 750);
  }

  // ── [E] 提示 / 灰框浮字（跟随 3D 位置）──
  function tip(html, posFn, { muted = false } = {}) {
    if (!html) { show(tipEl, false); tipPos = null; return; }
    if (tipEl.innerHTML !== html) tipEl.innerHTML = html;
    tipEl.classList.toggle('ch1-muted', muted);
    tipPos = posFn; show(tipEl, true);
  }
  function note(text, posFn) {
    if (!text) { show(noteEl, false); notePos = null; return; }
    noteEl.textContent = text; notePos = posFn; show(noteEl, true);
  }

  // ── 头顶气泡（§2.5：图标优先于短句，全房间同一时刻最多一个，由 npcAI 调度）──
  function bubble(text, posFn, { icon = false, iconKey = null } = {}) {
    bubbleEl.classList.toggle('ch1-icon', !!icon);
    bubbleEl.classList.toggle('ch1-icon-only', !!icon && !text);
    bubbleBody.innerHTML = '';
    if (icon) {
      const url = BUBBLE_ICON_URL[iconKey || text] || null;
      if (url) {
        const img = document.createElement('img');
        img.className = 'ch1-bubble-icon'; img.src = url; img.alt = '';
        bubbleBody.append(img);
      } else bubbleBody.textContent = text || '';
    } else bubbleBody.textContent = text || '';
    bubblePos = posFn; show(bubbleEl, true);
  }
  function hideBubble() { bubblePos = null; show(bubbleEl, false); }

  // ── npcdebug：状态名面板 + 每人头顶浮标（3D 范围圈由 main.js 画）──
  function setDebug(on) {
    debugOn = !!on;
    show(debugEl, debugOn); show(debugLabelsEl, debugOn);
  }
  function debug(rows) {
    if (!debugOn) return;
    debugEl.innerHTML = '<div class="ch1-debug-title">npcdebug · 行为状态机</div>'
      + rows.map((r) => `<div class="ch1-debug-row"><span>${r.name}</span><b>${r.text}</b></div>`).join('')
      + '<div class="ch1-debug-legend">黄 活动圈 · 青 6m · 橙 3.4m</div>';
    if (debugLabelsEl.children.length !== rows.length) {
      debugLabelsEl.innerHTML = rows.map(() => '<div class="ch1-debug-label"></div>').join('');
    }
    rows.forEach((r, i) => { debugLabelsEl.children[i].textContent = `${r.name} · ${r.text}`; });
    debugLabelData = rows.map((r) => ({ x: r.x, y: r.y ?? 3.55, z: r.z }));
  }

  function tick() {
    if (tipPos) { const [x, y, ok] = toScreen(tipPos()); tipEl.style.left = x + 'px'; tipEl.style.top = y + 'px'; tipEl.style.visibility = ok ? '' : 'hidden'; }
    if (notePos) { const [x, y, ok] = toScreen(notePos()); noteEl.style.left = x + 'px'; noteEl.style.top = y + 'px'; noteEl.style.visibility = ok ? '' : 'hidden'; }
    if (bubblePos) { const [x, y, ok] = toScreen(bubblePos()); bubbleEl.style.left = x + 'px'; bubbleEl.style.top = y + 'px'; bubbleEl.style.visibility = ok ? '' : 'hidden'; }
    if (debugOn) {
      for (let i = 0; i < debugLabelsEl.children.length; i++) {
        const d = debugLabelData[i]; if (!d) continue;
        W.set(d.x, d.y, d.z);
        const [x, y, ok] = toScreen(W);
        const el = debugLabelsEl.children[i];
        el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.visibility = ok ? '' : 'hidden';
      }
    }
  }

  // ── 对白（每行可推进，Esc 跳过整段）──
  function oneLine(line, name) {
    const isSys = line.who === 'system';
    dlgWho.textContent = isSys ? '' : (line.name || name || '');
    dlgText.textContent = line.text || '';
    dlgText.className = 'ch1-dlg-text' + (isSys ? ' ch1-system' : '');
    return new Promise((res) => { advance = () => { advance = null; res(); }; });
  }
  async function play(lines, { name = '' } = {}) {
    if (!lines?.length) return;
    hideBubble(); // §2.5 进入对话立即收起气泡
    mode = 'dlg'; skipAll = false; show(dlg, true);
    for (const l of lines) {
      if (skipAll) break;
      await oneLine(l, name);
    }
    show(dlg, false); mode = 'idle';
  }

  // ── 占位页 ──
  function panel({ title, sub = '', rows = [], note: footNote = '占位页 · 本切片不实装关卡内流程', cancelText = '取消' } = {}) {
    mode = 'panel';
    pTitle.textContent = title; pSub.textContent = sub; pNote.textContent = footNote;
    pCancel.textContent = cancelText;
    panelRows = rows; pRows.innerHTML = '';
    rows.forEach((r, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ch1-row' + (r.disabled ? ' ch1-disabled' : '');
      const k = document.createElement('span'); k.className = 'ch1-k'; k.textContent = String(i + 1);
      const label = document.createElement('span'); label.className = 'ch1-label'; label.textContent = r.label;
      const tag = document.createElement('span'); tag.className = 'ch1-tag'; tag.textContent = r.tag || '';
      b.append(k, label, tag);
      if (!r.disabled) b.addEventListener('pointerdown', (e) => { e.stopPropagation(); pickRow(i); });
      pRows.append(b);
    });
    show(shade, true);
    return new Promise((res) => { resolvePanel = res; });
  }
  function finishPanel(value) {
    if (mode !== 'panel' || !resolvePanel) return;
    show(shade, false); mode = 'idle';
    const r = resolvePanel; resolvePanel = null; panelRows = [];
    r(value);
  }
  function pickRow(i) {
    const r = panelRows[i];
    if (r && !r.disabled) finishPanel({ id: r.id, label: r.label });
  }
  const cancelPanel = () => finishPanel(null);

  // ── Esc 暂停 ──
  function pause(on) {
    if (on && mode !== 'idle') return false;
    mode = on ? 'pause' : 'idle'; show(pauseEl, on); return true;
  }
  $('.ch1-resume').addEventListener('pointerdown', () => { pause(false); });
  $('.ch1-leave').addEventListener('pointerdown', () => {
    const u = new URL(location.href); u.searchParams.delete('ch1room'); location.assign(u.toString());
  });

  // ── 全局输入 ──
  window.addEventListener('keydown', (e) => {
    if (mode === 'dlg') {
      if (e.code === 'Escape') { skipAll = true; e.preventDefault(); advance?.(); }
      else if (['Space', 'Enter', 'KeyE'].includes(e.code)) { e.preventDefault(); advance?.(); }
      return;
    }
    if (mode === 'panel') {
      if (e.code === 'Escape') { e.preventDefault(); cancelPanel(); }
      else if (/^Digit[1-9]$/.test(e.code)) pickRow(+e.code.slice(5) - 1);
      return;
    }
    if (mode === 'pause' && e.code === 'Escape') { e.preventDefault(); pause(false); return; }
    // 空闲时 Esc 由叠层自己接管暂停：房间主循环只读 ui.busy，不重复绑 Escape
    if (mode === 'idle' && e.code === 'Escape') { e.preventDefault(); pause(true); }
  });
  window.addEventListener('pointerdown', (e) => {
    if (mode === 'dlg' && (e.target === dlg || dlg.contains(e.target))) advance?.();
    else if (mode === 'panel' && e.target === shade) cancelPanel();
  });
  $('.ch1-panel-x').addEventListener('pointerdown', (e) => { e.stopPropagation(); cancelPanel(); });
  pCancel.addEventListener('pointerdown', (e) => { e.stopPropagation(); cancelPanel(); });

  return {
    root, system, tip, note, tick, play, panel, pause,
    bubble, hideBubble, setDebug, debug,
    get mode() { return mode; },
    get busy() { return mode !== 'idle'; },
    closeAll() { skipAll = true; advance?.(); cancelPanel(); pause(false); tip(null); note(null); hideBubble(); },
  };
}
