import { PRESETS, SLOTS, TABS, SKIN_COLORS, HAIR_COLORS, LOCKED_TEXT, getPreset, getPart, getSlot, partsForSlot, partsForTab, presetAppearance, normalizeAppearance, isModified, randomAppearance, comboLines, equipPart, setSameShoes, DEFAULT_OWNED, MESHY_TEST_MODE } from '../sys/appearance.js';
import { getPreview } from './preview.js';
import { h } from './dom.js';

// 外观编辑器（02 / 03a 登记表、05 游戏内外观共用；版式按 美术/参考图/界面/ V1.1）：
//   左上「1. 选择预设（5）」5 张预设卡；左下「2. 自定义 / 按部位更换」标签页 + 组件格（可收起，收起后显示「当前组合」）；右边预览台。
// 槽位 / 标签页 / 组件全部来自配置（sys/appearanceData.js）。没获得的组件是上锁格，只写「在世界中获得」；新获得没看过的带小红点。
export function createEditor({ value, owned = DEFAULT_OWNED, unseen = [], onChange, partLegend = '2. 自定义（可选）' } = {}) {
  let app = normalizeAppearance(value);
  let tab = TABS[0].id, collapsed = false, colorSlot = 'top';
  const pv = getPreview(), thumbs = pv.thumbs();
  const idx = () => Math.max(0, PRESETS.findIndex((p) => p.id === app.basePreset));

  // 1. 预设卡
  const cards = h('div', { class: 'pk-cards', role: 'listbox', tabindex: 0 }, PRESETS.map((p) => h('button', { type: 'button', class: 'pk-card', 'data-id': p.id, role: 'option', title: p.desc }, [
    h('img', { src: thumbs[p.id], alt: '' }), h('span', {}, p.name),
  ])));
  const fsPreset = h('fieldset', { class: 'fs fs-preset' }, [h('legend', {}, `* 1. 选择预设（${PRESETS.length}）`), cards]);
  // 2. 部位
  const tabs = h('div', { class: 'pt-tabs', role: 'tablist' }, TABS.map((t) => h('button', { type: 'button', 'data-tab': t.id, role: 'tab' }, t.name)));
  const grid = h('div', { class: 'pt-grid' });
  const combo = h('div', { class: 'pt-combo' });
  const fold = h('a', { class: 'pt-fold', href: '#', onclick: (e) => { e.preventDefault(); collapsed = !collapsed; sync(); } });
  const based = h('span', { class: 'pt-based' });
  const tools = h('div', { class: 'pt-tools' }, [based,
    h('button', { class: 'bt bt-sm', type: 'button', onclick: () => { app = randomAppearance(owned); sync(); } }, '随机'),
    h('button', { class: 'bt bt-sm', type: 'button', onclick: () => { app = presetAppearance(app.basePreset); sync(); } }, '恢复预设'),
  ]);
  const fsParts = h('fieldset', { class: 'fs fs-parts' }, [h('legend', {}, partLegend), fold, tabs, grid, combo, tools]);
  // 预览台
  const count = h('span', { class: 'pv-count' }), file = h('div', { class: 'pv-file' });
  const stage = h('div', { class: 'pk-stage' }, [
    h('span', { class: 'pv-tag' }, 'PREVIEW'), count,
    h('button', { class: 'pv-arrow l', type: 'button', 'aria-label': '上一套', onclick: () => step(-1) }),
    h('button', { class: 'pv-arrow r', type: 'button', 'aria-label': '下一套', onclick: () => step(1) }),
    h('div', { class: 'pv-cap' }, [file, h('div', { class: 'pv-hint' }, '拖动旋转')]),
  ]);
  const left = h('div', { class: 'pk-left' }, [fsPreset, MESHY_TEST_MODE ? null : fsParts]);
  const el = h('div', { class: MESHY_TEST_MODE ? 'pk pk-meshy' : 'pk' }, [left, stage]);

  // 组件格：深色小台 + 组件图标 + ID；选中打勾；上锁只写「在世界中获得」
  const tile = (part, on, onClick, sub = '') => {
    if (part && !owned.includes(part.id)) return h('div', { class: 'pt-cell locked', title: LOCKED_TEXT }, [h('i', { class: 'pt-lock' }), h('span', {}, LOCKED_TEXT)]);
    const kids = part ? [h('img', { src: pv.partIcon(part.id, part.catalog === 'hair' ? app.colors.hair : null), alt: '' }), h('span', {}, part.id)] : [h('b', { class: 'pt-none' }, '无'), h('span', {}, sub)];
    if (part && sub) kids.push(h('em', { class: 'pt-pt' }, sub));
    return h('button', { type: 'button', class: `pt-cell${on ? ' on' : ''}${part && unseen.includes(part.id) ? ' new' : ''}`, title: part ? `${part.name}　${part.id}` : '无', onclick: onClick }, kids);
  };
  const setPart = (slotId, id) => { app = equipPart(app, slotId, id); if (id) colorSlot = slotId; sync(); };
  const row = (kids, cls = '') => h('div', { class: `pt-row ${cls}` }, kids);
  const swatches = (list, cur, pick) => row(list.map((c) => { const hex = c.hex || c; return h('button', { type: 'button', class: `pt-swatch${(cur || '').toUpperCase() === hex.toUpperCase() ? ' on' : ''}`, style: `background:${hex}`, title: c.id ? `${c.id}${c.name ? ' ' + c.name : ''}　${hex}` : hex, onclick: () => pick(hex) }); }), 'sw');
  function renderGrid() {
    grid.innerHTML = '';
    if (tab === 'shoe') {
      const t = h('label', { class: 'pt-split' }, [h('input', { type: 'checkbox', ...(!app.splitShoes ? { checked: true } : {}) }), ' 左右同款']);
      t.querySelector('input').addEventListener('change', (e) => { app = setSameShoes(app, e.target.checked); sync(); });
      grid.append(t);
      for (const sid of app.splitShoes ? ['shoe_L', 'shoe_R'] : ['shoe_L']) {
        grid.append(h('div', { class: 'pt-sub' }, app.splitShoes ? getSlot(sid).name : '左右同款'));
        grid.append(row(partsForSlot(sid).map((p) => tile(p, app.parts[sid] === p.id, () => setPart(sid, p.id)))));
      }
      return;
    }
    if (tab === 'acc') { // 5 个挂点混在一页：点一件 = 戴到它的挂点（顶掉同挂点那件）；再点一次取下；「无」= 全部取下
      const accSlots = SLOTS.filter((s) => s.tab === 'acc');
      const none = tile(null, accSlots.every((s) => !app.parts[s.id]), () => { accSlots.forEach((s) => { app = equipPart(app, s.id, null); }); sync(); }, '全部取下');
      grid.append(row([none, ...partsForTab('acc').map((p) => { const s = accSlots.find((x) => x.point === p.point); const on = app.parts[s.id] === p.id; return tile(p, on, () => setPart(s.id, on ? null : p.id), s.name); })]));
      return;
    }
    if (tab === 'color') {
      grid.append(h('div', { class: 'pt-sub' }, '肤色'), swatches(SKIN_COLORS, app.skin, (hex) => { app.skin = hex; sync(); }));
      grid.append(h('div', { class: 'pt-sub' }, '发色'), swatches(HAIR_COLORS, app.colors.hair, (hex) => { app.colors.hair = hex; sync(); }));
      const worn = SLOTS.filter((s) => s.id !== 'hair' && app.parts[s.id]); if (!worn.some((s) => s.id === colorSlot)) colorSlot = worn[0]?.id;
      grid.append(h('div', { class: 'pt-sub' }, '组件主色'), row(worn.map((s) => h('button', { type: 'button', class: `pt-chip${s.id === colorSlot ? ' on' : ''}`, onclick: () => { colorSlot = s.id; sync(); } }, [h('i', { style: `background:${app.colors[s.id]}` }), `${s.name} ${app.parts[s.id]}`])), 'chips'));
      if (colorSlot) grid.append(swatches(getPart(app.parts[colorSlot]).colors, app.colors[colorSlot], (hex) => { app.colors[colorSlot] = hex; if (!app.splitShoes && colorSlot.startsWith('shoe_')) app.colors.shoe_L = app.colors.shoe_R = hex; sync(); }));
      return;
    }
    const sid = SLOTS.find((s) => s.tab === tab).id;
    grid.append(row(partsForSlot(sid).map((p) => tile(p, app.parts[sid] === p.id, () => setPart(sid, p.id)))));
  }
  function renderCombo() {
    combo.innerHTML = ''; combo.append(h('div', { class: 'pt-sub' }, '当前组合'));
    combo.append(h('div', { class: 'cb-list' }, comboLines(app).map((l) => h('div', { class: 'cb-row' }, [h('span', {}, l.slot), h('b', {}, l.id), h('i', { style: `background:${l.hex}` }), h('code', {}, l.hex)]))));
  }
  function sync() {
    app = normalizeAppearance(app);
    cards.querySelectorAll('.pk-card').forEach((c) => {
      const selected = c.dataset.id === app.basePreset;
      c.classList.toggle('on', selected);
      c.setAttribute('aria-selected', String(selected));
    });
    const pr = getPreset(app.basePreset), mod = !MESHY_TEST_MODE && isModified(app);
    count.textContent = `${pr.no} / ${String(PRESETS.length).padStart(2, '0')}`;
    file.textContent = pr.name + (mod ? '*' : '');
    if (!MESHY_TEST_MODE) {
      tabs.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      based.textContent = `基于：${pr.name}${mod ? '（已修改）' : ''}`;
      fold.textContent = collapsed ? '[ 展开 ]' : '[ 收起 ]'; fsParts.classList.toggle('folded', collapsed);
      if (collapsed) renderCombo(); else renderGrid();
    }
    pv.set(app); onChange?.(structuredClone(app));
  }
  const step = (d) => { app = presetAppearance(PRESETS[(idx() + d + PRESETS.length) % PRESETS.length].id); sync(); };
  cards.addEventListener('click', (e) => { const c = e.target.closest('.pk-card'); if (c) { app = presetAppearance(c.dataset.id); sync(); } });
  tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { tab = b.dataset.tab; collapsed = false; sync(); } });
  const onKey = (e) => {
    if (!el.isConnected) return;
    if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') return;
    if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
  };
  addEventListener('keydown', onKey);
  return {
    el, get value() { return structuredClone(app); },
    mount() { pv.attach(stage, app); sync(); },
    destroy() { removeEventListener('keydown', onKey); },
    setTab(t) { tab = t; collapsed = false; sync(); },
    setCollapsed(v) { collapsed = !!v; sync(); },
    focusPart(id) { const p = getPart(id); const s = SLOTS.find((x) => p && x.catalog === p.catalog); if (s) { tab = s.tab; collapsed = false; sync(); } }, // 09「去看看」定位
    reset() { app = presetAppearance(PRESETS[0].id); sync(); },
  };
}
