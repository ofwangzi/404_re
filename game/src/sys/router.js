// 流程路由：首次访问 404 → 访客登记 → 登记失败 → 硬切黑 → 序章 P-00/P-01/坠落 → 初始房间（P-02~P-04）→ 下一幕占位；
// 回访主界面；游戏内 Esc 菜单（外观 / 设置 / 返回主界面 / 离开）。存档读写都在这里调 sys/save.js。
import { createSaveStore, sceneName, CUTSCENE_CHECKPOINTS, DEFAULT_SETTINGS, SAVE_KEY } from './save.js';
import { applySettings, getSettings, setSettingsHooks, unlockAudio } from './settings.js';
import { getPart, getOutfitStyle, presetAppearance, canonStyleId, DEFAULT_OUTFIT_ID, tabForPart, tabName } from './appearance.js';
import { startPrologue } from '../scenes/prologueHost.js';
import * as S from '../ui/screens.js';
import { getPreview } from '../ui/preview.js';
import { h, wait } from '../ui/dom.js';

const HOME_URL = null; // 「离开这个页面」要去的个人主页（还没有 → 显示占位页）

export function bootRouter(room) {
  const params = new URLSearchParams(location.search);
  const store = createSaveStore();
  const ui = h('div', { id: 'ui' }); document.body.append(ui);
  const fit = () => document.documentElement.style.setProperty('--s', Math.min(innerWidth / 1920, innerHeight / 1080)); fit(); addEventListener('resize', fit);
  const bg = (m) => { document.documentElement.dataset.bg = m; room.setVisible(m !== 'hidden'); };
  let base = null, overlays = [], mode = 'boot', roomStarted = false;

  // ── 存档调试参数 ──
  if (params.get('save') === 'clear') store.clear();
  if (params.get('save') === 'demo' || params.get('save') === 'demo_v1') {
    if (params.get('save') === 'demo_v1') localStorage.setItem(SAVE_KEY, JSON.stringify({ version: 1, nickname: '小满', appearance: 'hoodie_up', checkpoint: 'P-03', flags: {}, jump_count: 0, settings: { crt_effect: true }, updated_at: '2026-11-03T13:40:00Z' }));
    else store.create({ nickname: params.get('nick') || '小满', appearance: presetAppearance(params.get('preset') || DEFAULT_OUTFIT_ID), checkpoint: params.get('cp_save') || 'P-03', settings: getSettings() });
  }
  const save = () => store.load();
  const ensureSave = () => save() || store.create({ nickname: '小满', appearance: presetAppearance(DEFAULT_OUTFIT_ID), checkpoint: 'P-03' });

  // ── 设置 ──
  setSettingsHooks({ setBloom: (k) => room.setBloom(k), setQuality: (q) => room.setQuality?.(q) });
  applySettings(save()?.settings || getSettings(), { fullscreen: false });
  const changeSettings = (s) => { applySettings(s); if (save()) store.update({ settings: getSettings() }); };
  room.hooks.sensitivity = () => getSettings().mouse_sensitivity;

  // ── 画面管理 ──
  const mount = (x) => { const el = x.el || x; ui.append(el); x.mount?.(); return el; };
  function setBase(x) { clearAll(); base = mount(x); }
  function push(x) { const el = mount(x); overlays.push({ el, x }); return el; }
  function pop() { const o = overlays.pop(); o?.el.remove(); }
  function clearAll() { overlays.forEach((o) => o.el.remove()); overlays = []; base?.remove(); base = null; }
  const nocursor = (b) => document.documentElement.classList.toggle('nocursor', b);

  // ── 首次访问 ──
  function first404() {
    mode = '404'; bg('hidden');
    setBase(S.page404({ onRetry: async () => { unlockAudio(); await wait(300 + Math.random() * 200); register(); } }));
  }
  function register({ autoFail = false } = {}) {
    mode = 'register'; bg('hidden');
    const reg = S.pageRegister({ appearance: presetAppearance(params.get('preset') || DEFAULT_OUTFIT_ID), ownedStyles: save()?.ownedStyles, nickname: params.get('nick') || '',
      onSubmit: async ({ nickname, appearance }) => {
        store.create({ nickname, appearance, checkpoint: 'P-00', settings: getSettings() }); // 登记后立刻存档
        console.log('[save] 新档', nickname);
        await S.typeFail(reg, { nickname, appearance, textSpeed: getSettings().text_speed, instant: autoFail });
        if (autoFail) return; // ?screen=fail：停在失败画面
        hardCutToPrologue('P00');
      } });
    setBase(reg);
    if (autoFail) setTimeout(() => reg.el.querySelector('form').requestSubmit(), 50);
    if (params.get('focus') === 'nick') setTimeout(() => reg.focusNick(), 60);
    if (params.get('tab')) setTimeout(() => reg.editor.setTab(params.get('tab')), 40);
    if (params.get('fold')) setTimeout(() => reg.editor.setCollapsed(true), 50); // 03a：自定义区收起，显示「当前组合」
  }
  // 硬切全黑（无 Logo、隐藏光标）→ P-00
  function hardCutToPrologue(from = 'P00') {
    clearAll(); bg('hidden'); mode = 'prologue'; nocursor(true); room.hud.clear();
    if (save()?.appearance) room.setAppearance(save().appearance, { glitch: false });
    startPrologue({ from, autoClicks: +(params.get('clicks') || 0),
      onCheckpoint: (cp) => { store.checkpoint(cp); nocursor(cp === 'P-00'); },
      onDone: (h) => { nocursor(false); enterRoom('P-02', { drop: !!h?.handoff }); h?.handoff?.(); } }); // 2D 坠落结束：房间先在底下开始 3D 坠落，2D 层再淡出（不硬切）
  }
  function enterRoom(cp, opts = {}) {
    clearAll(); bg('none'); mode = 'game'; roomStarted = true;
    if (String(cp || '').startsWith('C1')) { room.enterChapter1?.(save()); return; }
    if (cp === 'P-02') store.checkpoint('P-02');
    room.enter(cp, save()?.appearance, opts);
  }

  // ── 房间回调 ──
  room.hooks.checkpoint = (cp) => { store.checkpoint(cp); console.log('[save] 检查点', cp); };
  room.hooks.jump = (n) => { const s = save(); if (s) store.update({ jump_count: s.jump_count + 1 }); };
  room.hooks.identity = (onConfirm) => {
    const s = save() || { nickname: '404', appearance: presetAppearance(DEFAULT_OUTFIT_ID) };
    bg('dim62');
    const w = S.winIdentity({ nickname: s.nickname, appearance: s.appearance, side: new URLSearchParams(location.search).get('morph') !== '0', onConfirm: () => { overlays = overlays.filter((o) => o.el !== w.el); bg('none'); onConfirm(); } });
    push(w);
    if (room.autoConfirmAfter !== null) setTimeout(() => w.confirm(), room.autoConfirmAfter * 1000);
  };
  room.hooks.chapterRoomSave = (ch1Room) => {
    const s = save(); if (!s) return;
    store.update({ checkpoint: 'C1-ROOM', flags: { ...s.flags, p04_door: true, ch1Room } });
  };
  room.hooks.door = () => { // 序章完成后接重写的第一章房间。
    const s = save(); if (s) store.update({ flags: { ...s.flags, p04_door: true }, checkpoint: 'C1-ROOM' });
    clearAll(); mode = 'game'; bg('none'); roomStarted = true;
    room.hud.clear(); room.hud.fadeWhite(1.2);
    room.enterChapter1?.(store.load());
  };

  // ── 回访主界面 ──
  function home() {
    const s = save(); if (!s) return first404();
    mode = 'home'; room.setPaused(true);
    if (!roomStarted) room.idle(s.appearance);
    bg('home'); room.hud.clear();
    setBase(S.pageHome({ save: s,
      onContinue: () => {
        if (roomStarted) { clearAll(); bg('none'); mode = 'game'; room.setPaused(false); return; }
        unlockAudio(); room.setPaused(false);
        if (CUTSCENE_CHECKPOINTS.includes(s.checkpoint)) hardCutToPrologue('P00'); // P-00~P-02 中途退出：从 P-00 重来
        else enterRoom(s.checkpoint);
      },
      onRestart: () => openRestart(),
      onSettings: () => push(S.winSettings({ settings: getSettings(), defaults: DEFAULT_SETTINGS, onChange: changeSettings, onBack: pop, over404: true, who: `${s.nickname} · 主界面` })),
      onLeave: () => leave(),
    }));
  }
  function openRestart() {
    const s = save();
    push(S.dlgConfirm({ text: `这会删除 ${s.nickname} 的全部记录。`, sub: '删除后将以首次访客身份重新进入。', onOk: () => { store.clear(); location.assign(location.pathname); }, onCancel: pop }));
  }
  function leave() {
    if (HOME_URL) { location.assign(HOME_URL); return; }
    clearAll(); bg('hidden'); mode = 'leave';
    setBase(S.pageLeave({ onBack: () => (save() ? home() : first404()) }));
  }

  // ── 游戏内 Esc 菜单 ──
  function openMenu() {
    const s = save(); if (!s) return;
    room.setPaused(true); bg('blur'); mode = 'menu';
    push(S.winMenu({ nickname: s.nickname, checkpoint: s.checkpoint, avatar: getPreview().shot(s.appearance, [92, 112]), newParts: s.newPartsUnseen.length > 0,
      onContinue: closeMenu,
      onAppearance: () => openAppearance(),
      onSettings: () => push(S.winSettings({ settings: getSettings(), defaults: DEFAULT_SETTINGS, onChange: changeSettings, onBack: pop, who: `${s.nickname} · 已暂停` })),
      onHome: () => { store.update({}); overlays.forEach((o) => o.el.remove()); overlays = []; home(); },
      onLeave: () => { store.update({}); leave(); },
    }));
  }
  function openAppearance(focus = null) {
    const s = save();
    const w = S.winAppearance({ appearance: s.appearance, ownedStyles: s.ownedStyles, nickname: s.nickname, checkpoint: s.checkpoint, focus,
      onApply: (app) => { store.update({ appearance: app }); store.markPartsSeen(); closeMenu(); room.setAppearance(app); console.log('[save] 外观', app.basePreset); },
      onBack: () => { store.markPartsSeen(); pop(); } });
    push(w);
  }
  function closeMenu() { overlays.forEach((o) => o.el.remove()); overlays = []; bg('none'); mode = 'game'; room.setPaused(false); }
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (mode === 'game' && !overlays.length) { if (room.escAllowed) { e.preventDefault(); openMenu(); } return; } // 过场（P-00~P-02、身份确认）中 Esc 无效
    if (mode === 'menu') { e.preventDefault(); if (overlays.length > 1) pop(); else closeMenu(); return; }
    if ((mode === 'home') && overlays.length) { e.preventDefault(); pop(); }
  });

  // ── 世界拾取外观（剧情 / 拾取 / 支线统一调这个）：弹 09「下载完成」；过场中排队，过场结束再出现 ──
  const toastQ = []; let toastOn = null;
  const canToast = () => mode === 'home' || mode === 'menu' || (mode === 'game' && room.escAllowed);
  function flushToast() {
    if (toastOn || !toastQ.length || !canToast()) return;
    const p = toastQ.shift();
    const outfit = p.catalog === 'outfit';
    const tabN = outfit ? '造型套装' : tabName(tabForPart(p));
    const icon = outfit ? `${import.meta.env.BASE_URL || './'}char/meshy/${p.id}_male.png` : getPreview().partIcon(p.id);
    toastOn = S.winPartToast({ part: p, icon, path: outfit ? '造型套装' : `外观 › ${tabN}`,
      onLook: () => { toastOn = null; if (mode === 'game' || mode === 'menu') { if (mode !== 'menu') openMenu(); openAppearance(p.id); } flushToast(); },
      onClose: () => { toastOn = null; flushToast(); } });
    document.body.append(toastOn.el);
  }
  setInterval(flushToast, 500);
  function unlockPart(id) {
    const style = canonStyleId(id);
    if (style) {
      if (!store.unlockStyle(style)) return false;
      const meta = getOutfitStyle(style);
      toastQ.push({ id: style, name: meta.name, catalog: 'outfit' });
      flushToast();
      return true;
    }
    if (!store.unlockPart(id)) return false;
    toastQ.push(getPart(id)); flushToast();
    return true;
  }
  window.__game = { store, unlockPart, unlockStyle: (id) => unlockPart(id), openMenu, home, room };

  // ── 起始画面（含调试 ?screen=）──
  const scr = params.get('screen');
  if (params.get('ch1room') === '1') { ensureSave(); return enterRoom('C1-ROOM'); }
  if (params.get('unlock')) { ensureSave(); params.get('unlock').split(',').forEach(unlockPart); }
  if (!scr && room.legacy) { // 旧调试参数（flow=0 / state=… / fade=）：直接进房间
    mode = 'game'; roomStarted = true; bg('none'); room.startLegacy(room.legacy); return;
  }
  switch (scr) {
    case '404': return first404();
    case 'register': return register();
    case 'parts': mode = 'sheet'; bg('hidden'); return setBase({ el: S.pageSheet() }); // 组件总表
    case 'fail': return register({ autoFail: true });
    case 'home': ensureSave(); return home();
    case 'restart': ensureSave(); home(); return openRestart();
    case 'leave': return leave();
    case 'p00': ensureSave(); return hardCutToPrologue('P00');
    case 'p01': ensureSave(); return hardCutToPrologue('P01');
    case 'fall': ensureSave(); return hardCutToPrologue('P02');
    case 'p02': ensureSave(); return enterRoom('P-02');
    case 'drop': ensureSave(); return enterRoom('P-02', { drop: true }); // 3D 坠落段
    case 'confirm': ensureSave(); return enterRoom('P-03');
    case 'play': ensureSave(); store.checkpoint('P-03'); clearAll(); bg('none'); mode = 'game'; roomStarted = true; return room.debugPlay(save()?.appearance); // 直接到“确认后可操作”
    case 'menu': return startPlaying(() => openMenu());
    case 'appearance': return startPlaying(() => { openMenu(); openAppearance(); const tab = params.get('tab'); if (tab) setTimeout(() => overlays.at(-1)?.x?.setTab?.(tab), 50); });
    case 'settings': return startPlaying(() => { openMenu(); push(S.winSettings({ settings: getSettings(), defaults: DEFAULT_SETTINGS, onChange: changeSettings, onBack: pop, who: `${save().nickname} · 已暂停` })); });
    case 'door': ensureSave(); enterRoom('P-04'); room.debugDoor('near'); return;
    case 'enter': ensureSave(); enterRoom('P-04'); room.debugDoor('ready'); room.debugDoor('near'); room.debugDoor('enter'); return;
    case 'jump': ensureSave(); enterRoom('P-04'); return setTimeout(() => room.debugJump(+(params.get('n') || 6)), 300);
    case 'next': ensureSave(); return room.hooks.door();
    default: return save() ? home() : first404();
  }
  function startPlaying(fn) { ensureSave(); store.checkpoint('P-03'); enterRoom('P-04'); setTimeout(fn, 300); }
}
export { sceneName };
