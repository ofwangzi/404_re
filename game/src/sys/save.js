// 存档（策划 §5）：localStorage 单存档位，带版本号，只存检查点（不存精确坐标）。
// 纯逻辑 + 可注入 storage，方便 node 里测试（tests/sys.test.mjs）。
import { DEFAULT_PRESET, DEFAULT_OWNED, DEFAULT_OWNED_STYLES, PARTS, canonStyleId, normalizeAppearance } from './appearance.js';
import { LEGACY_PARTS, OUTFIT_STYLES } from './appearanceData.js';
import { NICK_DEFAULT } from './nickname.js';

export const SAVE_KEY = 'grey_ink_404.save';
const STYLE_IDS = new Set(OUTFIT_STYLES.map((s) => s.id));
export function normalizeOwnedStyles(list, appearanceId) {
  const extra = Array.isArray(list) ? list.map(canonStyleId).filter((id) => STYLE_IDS.has(id)) : [];
  const worn = canonStyleId(appearanceId);
  return [...new Set([...DEFAULT_OWNED_STYLES, ...extra, ...(worn && STYLE_IDS.has(worn) ? [worn] : [])])];
}
export const SAVE_VERSION = 3; // v3：外观按美术 4.x 的 10 槽位 + 组件主色（v2 是 V0.1 的 8 槽）；v1 / v2 旧档自动迁移
// 检查点 → 场景名（主界面 / 菜单显示用）。P-00~P-02 是开场演出，Esc 无效。
export const CHECKPOINTS = {
  'C1-ROOM': '第一章 · 灰盒房间',
  'P-00': '黑屏', 'P-01': '错误请求', 'P-02': 'AI 出现', 'P-03': '初始房间', 'P-04': '初始房间 · 白门',
  'C1-00': '第一章 · 运动场大门', 'C1-02': '第一章 · 篮球场', 'C1-03': '第一章 · 记录', 'C1-04': '第一章 · 西看台',
  'C1-05': '第一章 · 战术舱', 'C1-06': '第一章 · 发令台', 'C1-07': '第一章 · 维护道', 'C1-08': '第一章 · 控制室',
  'C1-09': '第一章 · 看台广播', 'C1-10': '第一章 · 计分塔', 'C1-END': '第一章 · 比赛结束', 'C1-PURGE': '第一章 · 净化',
  'C1-DONE': '第一章 · 断桥未实装',
};
export const CUTSCENE_CHECKPOINTS = ['P-00', 'P-01', 'P-02'];
export const sceneName = (cp) => CHECKPOINTS[cp] || cp || '未知';
export const DEFAULT_SETTINGS = Object.freeze({
  volume_master: 0.8, volume_music: 0.8, volume_sfx: 0.8, text_speed: 'normal',
  crt_effect: 'on', // 'on' | 'weak' | 'off'（策划表里是 开 / 弱 / 关；旧档的 true/false 迁移成 on/off）
  mouse_sensitivity: 1.0, fullscreen: false,
  quality: 'high', // 08 设置页：画质 低 / 中 / 高
  language: 'zh-CN', // 08：目前只有简体中文，English 之后提供
});
const clamp = (v, a, b, d) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : d);

export function normalizeSettings(s = {}) {
  const d = DEFAULT_SETTINGS;
  const crt = s.crt_effect === true ? 'on' : s.crt_effect === false ? 'off' : s.crt_effect;
  return {
    volume_master: clamp(s.volume_master, 0, 1, d.volume_master),
    volume_music: clamp(s.volume_music, 0, 1, d.volume_music),
    volume_sfx: clamp(s.volume_sfx, 0, 1, d.volume_sfx),
    text_speed: ['slow', 'normal', 'fast', 'instant'].includes(s.text_speed) ? s.text_speed : d.text_speed,
    crt_effect: ['on', 'weak', 'off'].includes(crt) ? crt : d.crt_effect,
    mouse_sensitivity: clamp(s.mouse_sensitivity, 0.5, 2, d.mouse_sensitivity),
    fullscreen: !!s.fullscreen,
    quality: ['low', 'mid', 'high'].includes(s.quality) ? s.quality : d.quality,
    language: s.language === 'zh-CN' ? s.language : d.language,
  };
}

export function newSave({ nickname = NICK_DEFAULT, appearance = DEFAULT_PRESET, checkpoint = 'P-00', settings, ownedStyles } = {}, now = new Date()) {
  const look = normalizeAppearance(appearance);
  return { version: SAVE_VERSION, nickname, appearance: look, ownedParts: [...DEFAULT_OWNED], newPartsUnseen: [],
    ownedStyles: normalizeOwnedStyles(ownedStyles, look.basePreset),
    checkpoint, flags: {}, jump_count: 0, settings: normalizeSettings(settings), updated_at: now.toISOString() };
}

// 读档校验：坏 JSON / 缺字段 / 版本更高 → 视为没有存档；旧版本在这里迁移
const PART_IDS = new Set(PARTS.map((p) => p.id));
export function parseSave(text) {
  let d; try { d = JSON.parse(text); } catch { return null; }
  if (!d || typeof d !== 'object' || typeof d.nickname !== 'string' || !d.nickname) return null;
  if (!Number.isInteger(d.version) || d.version < 1 || d.version > SAVE_VERSION) return null;
  // v1：appearance 是预设 id 字符串；v2：V0.1 的 8 槽结构。都在 normalizeAppearance 里迁移成 v3
  // 旧组件 id（v2）按对照表换成新编号；对不上的丢掉（第一批本来就全拥有）
  const owned = Array.isArray(d.ownedParts) ? d.ownedParts.map((id) => (PART_IDS.has(id) ? id : LEGACY_PARTS[id]?.[1])).filter((id) => PART_IDS.has(id)) : [];
  const ownedParts = [...new Set([...DEFAULT_OWNED, ...owned])];
  const appearance = normalizeAppearance(d.version === 1 ? String(d.appearance || DEFAULT_PRESET) : d.appearance);
  return {
    version: SAVE_VERSION, nickname: d.nickname,
    appearance,
    ownedParts, newPartsUnseen: Array.isArray(d.newPartsUnseen) ? [...new Set(d.newPartsUnseen.map((id) => (PART_IDS.has(id) ? id : LEGACY_PARTS[id]?.[1])))].filter((id) => ownedParts.includes(id)) : [],
    ownedStyles: normalizeOwnedStyles(d.ownedStyles, appearance.basePreset),
    checkpoint: CHECKPOINTS[d.checkpoint] ? d.checkpoint : 'P-00',
    flags: d.flags && typeof d.flags === 'object' ? d.flags : {}, jump_count: Number.isInteger(d.jump_count) ? d.jump_count : 0,
    settings: normalizeSettings(d.settings), updated_at: typeof d.updated_at === 'string' ? d.updated_at : new Date(0).toISOString(),
  };
}

const memStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

export function createSaveStore(storage = globalThis.localStorage || memStorage(), clock = () => new Date()) {
  let cache;
  const api = {
    load() { if (cache === undefined) cache = parseSave(storage.getItem(SAVE_KEY)); return cache ? structuredClone(cache) : null; },
    exists() { return !!api.load(); },
    write(data) { cache = { ...data, version: SAVE_VERSION, updated_at: clock().toISOString() }; storage.setItem(SAVE_KEY, JSON.stringify(cache)); return api.load(); },
    create(opts) { return api.write(newSave(opts, clock())); },
    update(patch) { const cur = api.load(); if (!cur) return null; return api.write({ ...cur, ...patch }); },
    checkpoint(cp) { return api.update({ checkpoint: cp }); },
    // 解锁组件（剧情 / 拾取 / 支线统一走这里）。返回 true = 新获得
    unlockPart(id) {
      const cur = api.load(); if (!cur || !PART_IDS.has(id) || cur.ownedParts.includes(id)) return false;
      api.write({ ...cur, ownedParts: [...cur.ownedParts, id], newPartsUnseen: [...new Set([...cur.newPartsUnseen, id])] }); return true;
    },
    // 套装解锁：05 / meshy_05 / meshy_05_male 都写成资产编号，男女一起开放。没有对应支线。
    unlockStyle(id) {
      const style = canonStyleId(id);
      const cur = api.load(); if (!cur || !style || cur.ownedStyles.includes(style)) return false;
      api.write({ ...cur, ownedStyles: [...cur.ownedStyles, style] }); return true;
    },
    markPartsSeen() { const cur = api.load(); if (cur?.newPartsUnseen.length) api.write({ ...cur, newPartsUnseen: [] }); },
    clear() { cache = null; storage.removeItem(SAVE_KEY); },
  };
  return api;
}

// 主界面“上次位置”的时间：YYYY-MM-DD HH:mm（本地时区）
export function formatTime(iso) {
  const d = new Date(iso); if (Number.isNaN(+d)) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
