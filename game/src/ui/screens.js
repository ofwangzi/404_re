import { h, win, link, btn, wait, typeInto } from './dom.js';
import { createOutfitPicker } from './outfitPicker.js';
import { getPreview } from './preview.js';
import { getPreset, describeAppearance, PRESETS, PARTS, TABS, SLOTS, presetAppearance, tabForPart, canonStyleId, DEFAULT_OWNED_STYLES } from '../sys/appearance.js';
import { validateNickname, NICK_MAX } from '../sys/nickname.js';
import { sceneName, formatTime } from '../sys/save.js';
import { TEXT_SPEED_MS } from '../sys/settings.js';

// 各个系统画面（版式按 美术/参考图/界面/ 01a–06）。只负责 DOM 和画面内交互，流程跳转交给 sys/router.js。
// 每个画面 = 全屏层 .scr（遮罩 / 背景）+ 里面一块 1920×1080 的 .stage（按视口等比缩放）。
const stage = (kids, cls = '') => h('div', { class: `stage ${cls}` }, kids);
const scr = (cls, kids) => h('div', { class: `scr ${cls}` }, kids);

// ───── Win98 风 404 窗口（01a/01b/01c 和离开页）─────
const brokenIcon = () => h('div', { class: 'w98-broken', 'aria-hidden': 'true' });
function w98Page(kids, { title = 'Error', status = 'Done' } = {}) {
  return h('div', { class: 'w98' }, [h('div', { class: 'w98-title' }, title), h('div', { class: 'w98-page' }, kids), h('div', { class: 'w98-status' }, status)]);
}
const big404 = (small) => [h('div', { class: `e404${small ? ' sm' : ''}`, 'data-t': '404' }, '404'), h('div', { class: `e404-sub${small ? ' sm' : ''}` }, 'PAGE NOT FOUND')];

// 首次访问：假 404（无 Logo、无标题，唯一能点的是 [ Retry ]）
export function page404({ onRetry }) {
  const retry = link('Retry', async () => { if (retry.disabled) return; retry.disabled = true; el.classList.add('loading'); await onRetry(); }, 'lk-404');
  const el = scr('scr-404', stage(w98Page([...big404(false), brokenIcon(), h('div', { class: 'w98-links' }, retry)])));
  return el;
}

// 回访：认出玩家；背后隐约透出初始房间
export function pageHome({ save, onContinue, onRestart, onSettings, onLeave }) {
  return scr('scr-404 scr-home', stage(w98Page([...big404(true),
    h('p', { class: 'hm-who' }, `……检测到回访访客：${save.nickname}`),
    h('p', { class: 'hm-where' }, `上次位置：${sceneName(save.checkpoint)}　${formatTime(save.updated_at)}`),
    h('nav', { class: 'w98-links col' }, [link('继续', onContinue, 'lk-404'), link('重新开始', onRestart, 'lk-404'), link('设置', onSettings, 'lk-404'), link('离开这个页面', onLeave, 'lk-404')]),
  ])));
}

// Win98 确认框（01c）：默认焦点在「取消」
export function dlgConfirm({ title = '确认', text, sub = '', okText = '确定', cancelText = '取消', onOk, onCancel }) {
  const cancel = h('button', { class: 'w98-btn', type: 'button', onclick: onCancel }, cancelText);
  const el = scr('scr-top scr-clear', stage(h('div', { class: 'w98-dlg', role: 'alertdialog' }, [
    h('div', { class: 'w98-dlg-bar' }, [h('span', {}, title), h('button', { class: 'w98-x', type: 'button', onclick: onCancel, 'aria-label': '关闭' }, '×')]),
    h('div', { class: 'w98-dlg-body' }, [h('i', { class: 'w98-warn' }), h('div', {}, [h('p', { class: 'w98-dlg-text' }, text), sub ? h('p', { class: 'w98-dlg-sub' }, sub) : null])]),
    h('div', { class: 'w98-dlg-btns' }, [h('button', { class: 'w98-btn', type: 'button', onclick: onOk }, okText), cancel]),
  ])));
  return { el, mount() { cancel.focus(); } };
}

// 离开这个页面（个人主页还没有：占位）
export function pageLeave({ onBack }) {
  return scr('scr-404', stage(w98Page([h('div', { class: 'e404-sub' }, 'about:blank'), h('p', { class: 'hm-where' }, '（个人主页 · 占位）这里以后会跳回个人主页。存档已保留。'),
    h('div', { class: 'w98-links' }, link('回到 404', onBack, 'lk-404'))], { title: 'about:blank' })));
}

// ───── 紫色圆角窗口里的老网页表单 ─────
function form({ title, sub, kids }) {
  return [h('div', { class: 'fm-head' }, [h('h1', {}, title[0]), h('span', { class: 'fm-en' }, title[1])]), h('p', { class: 'fm-sub' }, sub), ...kids];
}
const fieldset = (legend, kids, cls = '') => h('fieldset', { class: `fs ${cls}` }, [h('legend', {}, legend), ...[].concat(kids)]);

// 访客登记（02 / 03a）：在 404 页上方弹出，404 页压暗
export function pageRegister({ appearance, ownedStyles = DEFAULT_OWNED_STYLES, onSubmit, nickname = '' }) {
  const editor = createOutfitPicker({ value: appearance, owned: ownedStyles });
  const input = h('input', { class: 'in', maxlength: 24, placeholder: '留空则使用 404', autocomplete: 'off', spellcheck: 'false', value: nickname });
  const count = h('span', { class: 'in-count' }, `0 / ${NICK_MAX}`);
  const err = h('span', { class: 'fm-err', role: 'alert' });
  const dice = h('button', { class: 'bt-dice', type: 'button', title: '随机昵称', onclick: () => { const pool = ['小满', '灰墨', '访客_01', '迷路的人', 'NULL_2', '星球来客', '404-b']; input.value = pool[Math.floor(Math.random() * pool.length)]; upd(); dice.classList.add('spin'); setTimeout(() => dice.classList.remove('spin'), 300); } });
  const submit = h('button', { class: 'bt bt-main', type: 'submit' }, '提交登记');
  const reset = h('button', { class: 'bt', type: 'button', onclick: () => { input.value = ''; upd(); editor.reset?.(); } }, '重置');
  const status = h('div', { class: 'sw-status' }, 'Done');
  const upd = () => { count.textContent = `${[...input.value.trim()].length} / ${NICK_MAX}`; err.textContent = ''; };
  input.addEventListener('input', upd);
  const f = h('form', { class: 'fm', novalidate: true }, [
    editor.el,
    fieldset('昵称', [h('div', { class: 'nk-row' }, [h('label', { class: 'nk-label' }, '昵称'), h('div', { class: 'in-wrap' }, [input, count]), dice, h('span', { class: 'lk-small', onclick: () => dice.click() }, '随机')]),
      h('div', { class: 'fm-hint' }, [`留空则使用 404。1–${NICK_MAX} 个字；可用中英文、数字、_ 和 -。昵称只保存在这台浏览器里。`, err])], 'fs-nick'),
    h('div', { class: 'fm-foot' }, [h('span', { class: 'fm-keys' }, '←/→ 切换已开放套装　Enter 提交'), reset, submit]),
  ]);
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = validateNickname(input.value);
    if (!v.ok) { err.textContent = '× ' + v.message; input.focus(); return; }
    f.classList.add('fm-off'); f.querySelectorAll('input,button').forEach((x) => { x.disabled = true; }); editor.destroy();
    onSubmit({ nickname: v.value, appearance: editor.value });
  });
  const onKey = (e) => {
    if (!f.isConnected) return removeEventListener('keydown', onKey);
    if (f.classList.contains('fm-off')) return;
    if (e.key === 'Tab' && document.activeElement !== input) { e.preventDefault(); input.focus(); }
    else if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); f.requestSubmit(); }
  };
  addEventListener('keydown', onKey);
  const body = h('div', { class: 'sw-paper of-paper' }, [f]);
  const w = win({ title: 'VISITOR_REGISTER.EXE — 访客登记 · 选择造型', url: 'http://404/register', cls: 'sw-reg', body: [body, status] });
  const el = scr('scr-404 scr-under', [stage(w98Page([...big404(false), brokenIcon()]), 'under'), h('div', { class: 'scr-shade' }), stage(w)]);
  return { el, status, win: w, editor, mount() { editor.mount(); upd(); if (nickname) input.focus(); }, focusNick() { input.focus(); } };
}

// 登记失败（03b）：表单变灰，叠黑底日志框，逐行打出；FAILED 停 0.8 秒后由 router 硬切黑
export async function typeFail(reg, { nickname, appearance, textSpeed = 'normal', instant = false }) {
  reg.win.classList.add('sw-grey'); reg.status.textContent = 'Error on page.'; reg.status.classList.add('err');
  const log = h('pre', { class: 'log' }); const box = h('div', { class: 'log-box' }, [log, h('i', { class: 'gb a' }), h('i', { class: 'gb b' }), h('i', { class: 'gb c' })]);
  reg.win.append(box);
  const ms = instant ? 0 : TEXT_SPEED_MS[textSpeed] ?? 35;
  const k = (t) => h('span', { class: 'k' }, t), v = (t) => h('span', { class: 'v' }, '');
  const row = async (key, val) => { const r = h('div', {}, [k(key)]); const vs = v(); r.append(vs); log.append(r); await typeInto(vs, val, ms); if (!instant) await wait(400); };
  await row('VISITOR ID：', `NULL → ${nickname}`);
  await row('APPEARANCE：', describeAppearance(appearance)); // 03b：default_visitor；改过部位写 default_visitor*
  const last = h('div', {}, [h('span', { class: 'v' }, '')]); log.append(last);
  await typeInto(last.firstChild, 'REGISTER TO RESIDENT ARCHIVE ', ms);
  if (!instant) for (let i = 0; i < 2; i++) { last.firstChild.textContent += '…'; await wait(260); } else last.firstChild.textContent += '……';
  last.append(' ', h('span', { class: 'failed', 'data-t': 'FAILED' }, 'FAILED'));
  log.append(h('div', { class: 'cur' }, '_'));
  if (!instant) await wait(800);
}

// ───── 游戏内 Esc 菜单（04）─────
export function winMenu({ nickname, checkpoint, avatar, cutscene = false, newParts = false, onContinue, onAppearance, onSettings, onHome, onLeave }) {
  const ap = btn('外观', onAppearance, newParts ? 'dot' : ''); if (cutscene) ap.disabled = true;
  const go = btn('继续', onContinue, 'bt-main bt-play');
  const el = scr('scr-dim scr-blur', stage(win({ title: 'PAUSED — 菜单', url: 'Esc', cls: 'sw-menu', body: [h('div', { class: 'sw-paper' }, [
    h('div', { class: 'mn-head' }, [h('img', { class: 'mn-ava', src: avatar, alt: '' }), h('div', {}, [h('div', { class: 'mn-name' }, nickname), h('div', { class: 'mn-where' }, `${sceneName(checkpoint)} · 已暂停`)])]),
    h('nav', { class: 'mn-list' }, [go, ap, btn('设置', onSettings), btn('返回主界面', onHome), btn('离开这个页面', onLeave)]),
    h('div', { class: 'mn-foot' }, 'Esc 继续游戏　　离开前会自动存档'),
  ])] })));
  return { el, mount() { go.focus(); } };
}

// ───── 外观（05）：复用登记表的外观区，没有昵称框 ─────
export function winAppearance({ appearance, ownedStyles = DEFAULT_OWNED_STYLES, nickname, checkpoint, focus = null, onApply, onBack }) {
  const editor = createOutfitPicker({ value: appearance, owned: ownedStyles });
  const back = () => { editor.destroy(); onBack(); }, apply = () => { editor.destroy(); onApply(editor.value); };
  const onKey = (e) => { if (!el.isConnected) return removeEventListener('keydown', onKey); if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); apply(); } };
  addEventListener('keydown', onKey);
  const body = h('div', { class: 'sw-paper of-paper' }, [
    editor.el,
    h('div', { class: 'fm-foot' }, [h('span', { class: 'fm-keys' }, '←/→ 切换已开放套装　Enter 应用　Esc 返回'), btn('返回', back), btn('应用', apply, 'bt-main')]),
  ]);
  const el = scr('scr-dim scr-blur', stage(win({ title: 'APPEARANCE — 造型套装', url: `${nickname} · ${sceneName(checkpoint)}`, cls: 'sw-app', body: [body, h('div', { class: 'sw-status' }, 'Done')] })));
  return { el, mount() { editor.mount(); if (focus) editor.focusStyle(canonStyleId(focus) || focus); }, back, setTab() {}, editor };
}

// ───── 设置（08）：音量 / 画面 / 操作与文字 / 语言 四组；改了立即生效并存档 ─────
export function winSettings({ settings, defaults, onChange, onBack, over404 = false, who = '' }) {
  let s = { ...settings };
  const set = (k, v) => { s[k] = v; onChange({ ...s }); };
  const range = (k, label, min, max, step, fmt) => {
    const out = h('output', {}, fmt(s[k]));
    const r = h('input', { type: 'range', class: 'rg', min, max, step, value: s[k] });
    const paint = () => r.style.setProperty('--p', `${((+r.value - min) / (max - min)) * 100}%`); paint();
    r.addEventListener('input', () => { out.textContent = fmt(+r.value); paint(); set(k, +r.value); });
    return h('div', { class: 'st-row' }, [h('label', {}, label), r, out]);
  };
  const pct = (v) => String(Math.round(v * 100));
  let gid = 0;
  const radios = (k, opts) => { const name = 'st' + (gid++); return h('div', { class: 'st-radio' }, opts.map(([v, t]) => { const i = h('input', { type: 'radio', name, value: String(v), ...(String(s[k]) === String(v) ? { checked: true } : {}) }); i.addEventListener('change', () => set(k, v)); return h('label', {}, [i, h('span', {}, t)]); })); };
  const radio = (k, label, opts, extra = null) => h('div', { class: 'st-row' }, [h('label', {}, label), radios(k, opts), extra]);
  const check = (k, label) => { const i = h('input', { type: 'checkbox', ...(s[k] ? { checked: true } : {}) }); i.addEventListener('change', () => set(k, i.checked)); return h('label', { class: 'st-check' }, [i, h('span', {}, label)]); };
  const lang = h('select', { class: 'st-select' }, [h('option', { value: 'zh-CN', selected: true }, '简体中文'), h('option', { value: 'en', disabled: true }, 'English')]);
  const paper = h('div', { class: 'sw-paper' });
  const render = () => { paper.innerHTML = ''; paper.append(...form({ title: ['设置', 'SETTINGS'], sub: '修改会立即生效并保存在本地。', kids: [
    fieldset('音量', [range('volume_master', '总音量', 0, 1, 0.01, pct), range('volume_music', '音乐', 0, 1, 0.01, pct), range('volume_sfx', '音效', 0, 1, 0.01, pct)], 'st-g'),
    fieldset('画面', [radio('quality', '画质', [['low', '低'], ['mid', '中'], ['high', '高']], check('fullscreen', '全屏')),
      radio('crt_effect', 'CRT 与故障效果', [['on', '开'], ['weak', '弱'], ['off', '关']], h('span', { class: 'st-note' }, '对闪烁敏感可选「弱」或「关」'))], 'st-g'),
    fieldset('操作与文字', [range('mouse_sensitivity', '鼠标灵敏度', 0.5, 2, 0.1, (v) => v.toFixed(1)), radio('text_speed', '文字速度', [['slow', '慢'], ['normal', '正常'], ['fast', '快'], ['instant', '立即']])], 'st-g'),
    fieldset('语言', [h('div', { class: 'st-row' }, [h('label', {}, '界面语言'), h('div', { class: 'st-lang' }, [lang, h('span', { class: 'st-note' }, 'English（之后提供）')])])], 'st-g'),
    h('div', { class: 'fm-foot' }, [h('span', { class: 'fm-keys' }, 'Esc 返回'), btn('恢复默认', () => { s = { ...defaults }; onChange({ ...s }); render(); }), btn('返回', onBack, 'bt-main')]),
  ] })); };
  render();
  return scr(over404 ? 'scr-top scr-clear scr-shade-bg' : 'scr-dim scr-blur', stage(win({ title: 'SETTINGS — 设置', url: who || 'sys://settings', cls: 'sw-set', body: [paper, h('div', { class: 'sw-status' }, 'Done')] })));
}

// ───── 获得新外观（09）：右下角「下载完成」小窗；6 秒不操作自动收起 ─────
export function winPartToast({ part, icon, path, onLook, onClose }) {
  let done = false; const close = (fn) => { if (done) return; done = true; el.classList.add('out'); setTimeout(() => { el.remove(); fn?.(); }, 260); };
  const bar = h('div', { class: 'pt9-bar' }, Array.from({ length: 24 }, () => h('i')));
  const w = win({ title: '下载完成', url: '100%', cls: 'sw-toast9', body: [h('div', { class: 'sw-paper' }, [
    h('div', { class: 'pt9-body' }, [h('div', { class: 'pt9-ico' }, h('img', { src: icon, alt: '' })), h('div', { class: 'pt9-txt' }, [
      h('div', { class: 'pt9-k' }, '已获得新外观'), h('div', { class: 'pt9-name' }, [h('b', {}, part.name), h('code', {}, part.id)]), h('div', { class: 'pt9-k' }, `已保存到：${path}`),
    ])]),
    bar,
    h('div', { class: 'pt9-foot' }, [h('span', { class: 'fm-keys' }, '传输完毕 · 1 个文件'), btn('去看看', () => close(onLook), 'bt-main'), btn('关闭', () => close(onClose))]),
  ])] });
  const el = h('div', { class: 'toast9' }, w);
  const t = setTimeout(() => close(onClose), 6000);
  el.addEventListener('pointerenter', () => clearTimeout(t), { once: true });
  return { el, close: () => close(onClose) };
}

// ───── 初始房间：身份确认小窗（06）─────
export function winIdentity({ nickname, appearance, onConfirm, side = false }) {
  const pv = h('div', { class: 'id-stage' });
  const ok = btn('确认', () => { if (ok.disabled) return; ok.disabled = true; w.classList.add('sw-out'); setTimeout(() => { el.remove(); onConfirm(); }, 320); }, 'bt-main');
  const onKey = (e) => { if (!el.isConnected) return removeEventListener('keydown', onKey); if (e.key === 'Enter') { e.preventDefault(); ok.click(); } };
  addEventListener('keydown', onKey);
  const w = win({ title: 'IDENTITY CHECK — 身份确认', url: 'sys://visitor', cls: side ? 'sw-id sw-side' : 'sw-id', body: [h('div', { class: 'sw-paper' }, [
    h('div', { class: 'fm-head' }, [h('h1', {}, '身份确认')]), h('p', { class: 'fm-sub' }, '请确认以下访客信息。'),
    h('div', { class: 'id-body' }, [pv, h('div', { class: 'id-info' }, [
      h('div', { class: 'id-row' }, [h('span', {}, '昵称：'), h('b', {}, nickname)]),
      h('div', { class: 'id-row' }, [h('span', {}, '外观：'), h('b', { class: 'mono' }, describeAppearance(appearance))]),
      h('div', { class: 'id-foot' }, [h('span', { class: 'fm-keys' }, 'Enter 确认'), ok]),
    ])]),
  ])] });
  const el = scr('scr-dim62', stage(w));
  return { el, mount() { getPreview().attach(pv, appearance); }, confirm: () => ok.click() };
}

// ───── 调试：组件总表（?screen=parts，对照 07 / 07b）─────
export function pageSheet() {
  const pv = getPreview();
  const presets = h('div', { class: 'sh-row' }, PRESETS.map((p) => h('figure', { class: 'sh-pre' }, [h('img', { src: pv.shot(presetAppearance(p.id), [300, 360]) }), h('figcaption', {}, `${p.no} ${p.name}`)])));
  const groups = TABS.filter((t) => t.id !== 'color').map((t) => h('div', { class: 'sh-grp' }, [h('h3', {}, t.name), h('div', { class: 'sh-row' }, PARTS.filter((p) => tabForPart(p) === t.id).map((p) => h('figure', { class: `sh-part${p.source !== 'starter' ? ' world' : ''}` }, [h('img', { src: pv.partIcon(p.id) }), h('figcaption', {}, [h('b', {}, p.id), ' ', p.name, p.point ? ` · ${SLOTS.find((x) => x.point === p.point).name}` : ''])])))]));
  return h('div', { class: 'scr sh-page' }, [h('h2', {}, '外观组件总表（程序化占位 · 对照 07 / 07b）'), presets, ...groups]);
}

// ───── P-04 推门过曝后：P-05 占位 ─────
export function pageNextAct({ onHome }) {
  return scr('scr-next', [h('div', { class: 'nx-title' }, '进入下一幕'), h('div', { class: 'nx-sub' }, 'P-05　灰墨星球初见　·　未完待续'), h('div', { class: 'nx-act' }, link('返回主界面', onHome))]);
}
export { getPreset };
