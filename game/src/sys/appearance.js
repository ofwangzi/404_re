// 外观组件逻辑（纯函数，node 可测）：预设 → 组件组合、校验 / 迁移、随机、拥有列表。
// 外观数据结构（存档里的 appearance，见 save.js v3）：
//   { basePreset, parts: { 槽位: 组件id|null }, colors: { 槽位: '#RRGGBB' }, skin: '#RRGGBB', splitShoes }
//   colors.hair 就是发色；其余槽位是该组件的主色。
import { SLOTS, TABS, PARTS, PRESETS, DEFAULT_PRESET, STARTER_PARTS, SKIN_COLORS, HAIR_COLORS, RESTORE, LOCKED_TEXT, LEGACY_PRESET, LEGACY_PARTS, LEGACY_SHOES, MESHY_TEST_MODE, OUTFIT_PRESETS, OUTFIT_STYLES, OUTFIT_BASE_IDS, OUTFIT_LOCKED_IDS, OUTFIT_LOCKED_TITLE, OUTFIT_LOCKED_HINT, DEFAULT_OWNED_STYLES, DEFAULT_OUTFIT_ID } from './appearanceData.js';
export { SLOTS, TABS, PARTS, PRESETS, DEFAULT_PRESET, STARTER_PARTS, SKIN_COLORS, HAIR_COLORS, RESTORE, LOCKED_TEXT, MESHY_TEST_MODE, OUTFIT_PRESETS, OUTFIT_STYLES, OUTFIT_BASE_IDS, OUTFIT_LOCKED_IDS, OUTFIT_LOCKED_TITLE, OUTFIT_LOCKED_HINT, DEFAULT_OWNED_STYLES, DEFAULT_OUTFIT_ID };

const HEX = /^#[0-9a-f]{6}$/i;
const byId = new Map(PARTS.map((p) => [p.id, p]));
const outfitById = new Map(OUTFIT_PRESETS.flatMap((p) => [[p.id, p], [p.key, p]]));
const styleById = new Map(OUTFIT_STYLES.map((s) => [s.id, s]));
export const getPart = (id) => byId.get(id) || null;
export const getSlot = (id) => SLOTS.find((s) => s.id === id) || null;
export const getPreset = (id) => PRESETS.find((p) => p.id === id || p.key === id || p.id === LEGACY_PRESET[id]) || outfitById.get(id) || PRESETS[0];
export const isOutfitPresetId = (id) => outfitById.has(id);
export const getOutfitStyle = (id) => styleById.get(canonStyleId(id)) || null;
// 05 / meshy_05 / meshy_05_male / meshy_05_female → 资产编号。男女共用这一枚。
export function canonStyleId(id) {
  const s = String(id || '');
  if (styleById.has(s)) return s;
  const m = s.match(/^meshy_(0[1-9]|10)(?:_(?:male|female))?$/);
  return m && styleById.has(m[1]) ? m[1] : null;
}
export const outfitPresetId = (style, sex = 'male') => `meshy_${canonStyleId(style) || '01'}_${sex === 'female' ? 'female' : 'male'}`;
// 组件能不能放进某个槽位：类别一致；配饰还要挂点一致
export const fits = (part, slot) => !!part && !!slot && part.catalog === slot.catalog && (!slot.point || part.point === slot.point);
export const partsForSlot = (slotId) => { const s = getSlot(slotId); return s ? PARTS.filter((p) => fits(p, s)) : []; };
export const partsForTab = (tab) => PARTS.filter((p) => SLOTS.some((s) => s.tab === tab && fits(p, s)));
export const slotForPart = (part, side) => (part?.catalog === 'shoe' ? (side === 'L' ? 'shoe_L' : 'shoe_R') : SLOTS.find((s) => fits(part, s))?.id || null);
export const tabForPart = (part) => SLOTS.find((s) => fits(part, s))?.tab || null;
export const tabName = (tab) => TABS.find((t) => t.id === tab)?.name || '';
const skinHex = (v) => SKIN_COLORS.find((c) => c.id === v)?.hex || (HEX.test(v || '') ? v : null);

// 互斥（组件数据里的 excludes，双向）
export const conflicts = (a, b) => !!a && !!b && a !== b && (!!getPart(a)?.excludes?.includes(b) || !!getPart(b)?.excludes?.includes(a));
// 穿上 / 脱下一件：换件用该组件默认主色（发型保留发色）；脱掉互斥件；「左右同款」开着时左脚带右脚
export function equipPart(app, slotId, id) {
  const out = structuredClone(app), prev = out.parts[slotId];
  out.parts[slotId] = id;
  if (!id) delete out.colors[slotId];
  else if (id !== prev) out.colors[slotId] = slotId === 'hair' ? out.colors.hair : getPart(id).color;
  if (id) for (const s of SLOTS) if (s.id !== slotId && s.nullable && conflicts(out.parts[s.id], id)) { out.parts[s.id] = null; delete out.colors[s.id]; }
  if (!out.splitShoes && slotId === 'shoe_L') { out.parts.shoe_R = out.parts.shoe_L; out.colors.shoe_R = out.colors.shoe_L; }
  return out;
}
// 「左右同款」开关：打开 = 把左脚复制到右脚；关掉 = 两只保持现状，之后各自可换
export function setSameShoes(app, on) {
  const out = structuredClone(app); out.splitShoes = !on;
  if (on) { out.parts.shoe_R = out.parts.shoe_L; out.colors.shoe_R = out.colors.shoe_L; }
  return out;
}

// 默认拥有：第一批全部
export const DEFAULT_OWNED = [...STARTER_PARTS];

export function presetAppearance(presetId) {
  const p = getPreset(presetId);
  const parts = {}, colors = {};
  for (const s of SLOTS) { parts[s.id] = p.parts[s.id] ?? null; if (parts[s.id]) colors[s.id] = p.colors[s.id] || getPart(parts[s.id]).color; }
  const out = { basePreset: p.id, parts, colors, skin: skinHex(p.skin), splitShoes: true }; // 「左右同款」默认关
  if (p.style) { out.style = p.style; out.sex = p.sex; }
  return out;
}

// v2 旧结构（槽位 head / face / shoeL / shoeR / back，颜色槽 skin_color / hair_color）→ v3
function migrateV2(a) {
  const out = presetAppearance(LEGACY_PRESET[a.basePreset] || a.basePreset);
  for (const s of SLOTS) if (s.nullable) { out.parts[s.id] = null; delete out.colors[s.id]; }
  const put = (slot, id) => { if (!slot) return; out.parts[slot] = id; if (id) out.colors[slot] = getPart(id).color; else delete out.colors[slot]; };
  for (const [k, v] of Object.entries(a.parts || {})) {
    if (!v || typeof v !== 'string') continue;
    if (k === 'shoeL' || k === 'shoeR') { const kind = Object.keys(LEGACY_SHOES).find((x) => v.includes(x)); if (kind) put(k === 'shoeL' ? 'shoe_L' : 'shoe_R', LEGACY_SHOES[kind]); continue; }
    if (k === 'skin_color' && HEX.test(v)) { out.skin = v; continue; }
    if (k === 'hair_color' && HEX.test(v)) { out.colors.hair = v; continue; }
    const m = LEGACY_PARTS[v]; if (m) put(m[0], m[1]);
  }
  out.splitShoes = true;
  return out;
}

// 校验：缺的槽位用基础预设补；组件不存在 / 放错槽位 → 换回预设值；颜色必须是 #RRGGBB
export function normalizeAppearance(a) {
  const rawId = typeof a === 'string' ? a : a?.basePreset;
  if (isOutfitPresetId(rawId)) return presetAppearance(rawId);
  if (MESHY_TEST_MODE) return presetAppearance(rawId);
  if (typeof a === 'string' || a == null) return presetAppearance(a); // v1 旧档：appearance: "default_visitor"
  if (a.parts && ('shoeL' in a.parts || 'skin_color' in a.parts || 'head' in a.parts)) a = migrateV2(a);
  const base = presetAppearance(a.basePreset);
  const parts = { ...base.parts }, colors = {};
  for (const s of SLOTS) {
    const v = a.parts?.[s.id];
    if (v === null && s.nullable) parts[s.id] = null;
    else if (v && fits(getPart(v), s)) parts[s.id] = v;
    const id = parts[s.id];
    if (id) { const c = a.colors?.[s.id]; colors[s.id] = HEX.test(c || '') ? c.toUpperCase() : (id === base.parts[s.id] ? base.colors[s.id] : getPart(id).color); }
  }
  // 互斥：按槽位顺序，后面和前面冲突的那件脱掉（旧档 / 手改存档兜底）
  for (const s of SLOTS) { const id = parts[s.id]; if (!id || !s.nullable) continue; if (SLOTS.some((o) => o.id !== s.id && SLOTS.indexOf(o) < SLOTS.indexOf(s) && conflicts(parts[o.id], id))) { parts[s.id] = null; delete colors[s.id]; } }
  const skin = skinHex(a.skin) || base.skin;
  return { basePreset: base.basePreset, parts, colors, skin: skin.toUpperCase(), splitShoes: a.splitShoes !== false };
}

export function isModified(app) {
  const b = presetAppearance(app.basePreset);
  return b.skin !== app.skin || SLOTS.some((s) => (b.parts[s.id] ?? null) !== (app.parts[s.id] ?? null) || (app.parts[s.id] && (b.colors[s.id] || '').toUpperCase() !== (app.colors[s.id] || '').toUpperCase()));
}

export function randomAppearance(owned = DEFAULT_OWNED, rnd = Math.random) {
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const app = presetAppearance(pick(PRESETS).id);
  if (MESHY_TEST_MODE) return app;
  for (const s of SLOTS) {
    const opts = partsForSlot(s.id).filter((p) => owned.includes(p.id)).map((p) => p.id);
    if (s.nullable) opts.push(null, null, null);
    if (!opts.length) continue;
    const id = pick(opts); app.parts[s.id] = id;
    if (id) app.colors[s.id] = s.id === 'hair' ? pick(HAIR_COLORS).hex : pick(getPart(id).colors); else delete app.colors[s.id];
  }
  app.skin = pick(SKIN_COLORS).hex;
  app.splitShoes = true;
  return normalizeAppearance(app);
}
// 已选组件里有没拥有的（例如读到被改过的档）→ 换回预设值
export function enforceOwned(app, owned) {
  const base = presetAppearance(app.basePreset), out = structuredClone(app);
  for (const s of SLOTS) if (out.parts[s.id] && !owned.includes(out.parts[s.id])) { out.parts[s.id] = base.parts[s.id]; if (base.parts[s.id]) out.colors[s.id] = base.colors[s.id]; else delete out.colors[s.id]; }
  return out;
}
// 03b：日志写 default_visitor；改过部位写 default_visitor*
export const describeAppearance = (app) => `${getPreset(app.basePreset).name}${isModified(app) ? '*' : ''}`;
// 03a「当前组合」：每个部位的组件 ID 和色值
export const comboLines = (app) => [
  ...SLOTS.filter((s) => app.parts[s.id]).map((s) => ({ slot: s.name, id: app.parts[s.id], hex: app.colors[s.id] })),
  { slot: '肤色', id: SKIN_COLORS.find((c) => c.hex === app.skin)?.id || 'skin', hex: app.skin },
];

// restore 去饱和（美术 4.4）：HSL 饱和度乘 (1 - k)。皮肤、发色同样过一次
export function restoreHex(hex, k = RESTORE) {
  const n = parseInt(hex.slice(1), 16); let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const l = 0.299 * r + 0.587 * g + 0.114 * b; [r, g, b] = [r, g, b].map((v) => l + (v - l) * (1 - k));
  return '#' + [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}
