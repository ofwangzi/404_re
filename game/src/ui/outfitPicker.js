import { h } from './dom.js';
import { getPreview } from './preview.js';
import {
  OUTFIT_STYLES, OUTFIT_BASE_IDS, OUTFIT_LOCKED_IDS, OUTFIT_LOCKED_TITLE, OUTFIT_LOCKED_HINT,
  DEFAULT_OWNED_STYLES, getOutfitStyle, presetAppearance, normalizeAppearance, canonStyleId, outfitPresetId,
} from '../sys/appearance.js';

// 访客登记 / 游戏内外观共用的套装选择。上排 5 套基础，下排 5 套未解锁。
// 未解锁格先走故障，再叠当前性别的模糊造型，不显示名称，也不能选。
// 资产编号保持 01–10；暖冬来信仍是 08，只是排进基础行。
const base = import.meta.env.BASE_URL || './';
const thumb = (style, sex) => `${base}char/meshy/${style}_${sex}.png`;

export function createOutfitPicker({ value, owned = DEFAULT_OWNED_STYLES, onChange } = {}) {
  const ownedSet = () => new Set((owned || []).map(canonStyleId).filter(Boolean));
  let sex = 'male';
  let style = '01';
  const initial = normalizeAppearance(value);
  const initialStyle = canonStyleId(initial.basePreset);
  if (initialStyle && ownedSet().has(initialStyle)) {
    style = initialStyle;
    sex = initial.sex === 'female' ? 'female' : 'male';
  }

  const nameEl = h('div', { class: 'of-title' });
  const descEl = h('div', { class: 'of-desc' });
  const rows = h('div', { class: 'of-rows' });
  const sexBar = h('div', { class: 'of-sex', role: 'group', 'aria-label': '性别' });
  const stage = h('div', { class: 'pk-stage of-stage' }, [
    h('span', { class: 'pv-tag' }, 'PREVIEW'),
    h('div', { class: 'of-cap' }, [nameEl, descEl]),
    sexBar,
  ]);
  const el = h('div', { class: 'pk pk-outfit' }, [
    h('div', { class: 'pk-left of-left' }, [
      h('div', { class: 'of-head' }, [
        h('b', {}, '造型套装'),
        h('span', {}, '共 10 套 · 每套含男 / 女两个版本'),
      ]),
      rows,
    ]),
    stage,
  ]);
  const pv = getPreview();

  const current = () => presetAppearance(outfitPresetId(style, sex));
  function renderSex() {
    sexBar.replaceChildren(...[['male', '男'], ['female', '女']].map(([id, label]) => h('button', {
      type: 'button',
      class: `of-sex-btn${sex === id ? ' on' : ''}`,
      'aria-pressed': String(sex === id),
      onclick: () => { sex = id; sync(); },
    }, [label, sex === id ? h('i', { class: 'of-dot', 'aria-hidden': 'true' }) : null])));
  }
  function card(id) {
    const meta = getOutfitStyle(id);
    const locked = !ownedSet().has(id);
    const on = !locked && style === id;
    const img = h('img', { src: thumb(id, sex), alt: '' });
    if (locked) {
      return h('div', {
        class: 'of-card locked',
        'data-style': id,
        'data-locked': '1',
        role: 'img',
        'aria-disabled': 'true',
        'aria-label': `${OUTFIT_LOCKED_TITLE}。${OUTFIT_LOCKED_HINT}`,
        title: OUTFIT_LOCKED_HINT,
      }, [img, h('span', { class: 'of-glitch', 'aria-hidden': 'true' })]);
    }
    return h('button', {
      type: 'button',
      class: `of-card${on ? ' on' : ''}`,
      'data-style': id,
      'data-locked': '0',
      'aria-pressed': String(on),
      onclick: () => { style = id; sync(); },
    }, [
      h('span', { class: 'of-no' }, id),
      img,
      h('span', { class: 'of-name' }, meta.name),
      on ? h('em', { class: 'of-badge' }, '已选') : null,
    ]);
  }
  function section(title, ids, note) {
    const open = ids.filter((id) => ownedSet().has(id)).length;
    return h('section', { class: 'of-sec' }, [
      h('header', { class: 'of-sec-h' }, [
        h('b', {}, title),
        h('span', {}, note(open, ids.length)),
      ]),
      h('div', { class: 'of-grid' }, ids.map(card)),
    ]);
  }
  function sync() {
    if (!ownedSet().has(style)) style = OUTFIT_BASE_IDS.find((id) => ownedSet().has(id)) || '01';
    const meta = getOutfitStyle(style);
    rows.replaceChildren(
      section('基础套装', OUTFIT_BASE_IDS, (n, t) => `${n}/${t} 已开放`),
      section(OUTFIT_LOCKED_TITLE, OUTFIT_LOCKED_IDS, (n, t) => `${n}/${t} · ${OUTFIT_LOCKED_HINT}`),
    );
    nameEl.textContent = `${style} ${meta.name}`;
    descEl.textContent = meta.desc;
    renderSex();
    const next = current();
    pv.set(next);
    onChange?.(structuredClone(next));
  }
  const unlocked = () => [...OUTFIT_BASE_IDS, ...OUTFIT_LOCKED_IDS].filter((id) => ownedSet().has(id));
  const step = (d) => {
    const list = unlocked();
    if (!list.length) return;
    const i = Math.max(0, list.indexOf(style));
    style = list[(i + d + list.length) % list.length];
    sync();
  };
  const onKey = (e) => {
    if (!el.isConnected || e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { step(e.key === 'ArrowRight' ? 1 : -1); e.preventDefault(); }
  };
  addEventListener('keydown', onKey);
  return {
    el,
    get value() { return current(); },
    mount() { pv.attach(stage, current()); sync(); },
    destroy() { removeEventListener('keydown', onKey); },
    reset() { style = '01'; sex = 'male'; sync(); },
    focusStyle(id) { const s = canonStyleId(id); if (s && ownedSet().has(s)) { style = s; sync(); } },
  };
}
