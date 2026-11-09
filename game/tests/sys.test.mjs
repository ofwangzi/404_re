// 快速逻辑检查：node tests/sys.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BODY_MODEL } from '../src/sys/appearanceData.js';
import { validateNickname } from '../src/sys/nickname.js';
import { createSaveStore, parseSave, SAVE_KEY, SAVE_VERSION, normalizeSettings } from '../src/sys/save.js';
import { presetAppearance, normalizeAppearance, isModified, randomAppearance, DEFAULT_OWNED, SLOTS, PARTS, PRESETS, getPart, getSlot, fits, describeAppearance, restoreHex, comboLines, enforceOwned, equipPart, setSameShoes, conflicts } from '../src/sys/appearance.js';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const V = validateNickname;
t('空 → 404', () => { assert.deepEqual(V(''), { ok: true, value: '404', defaulted: true }); assert.equal(V('   ').value, '404'); assert.equal(V(null).value, '404'); });
t('去首尾空格', () => assert.equal(V('  灰墨  ').value, '灰墨'));
t('中英数字 _ -', () => { for (const s of ['灰墨', 'Neo_01', 'a-b', '访客404', 'x']) assert.equal(V(s).ok, true, s); });
t('10 个字上限（中文按 1 个）', () => { assert.equal(V('一二三四五六七八九十').ok, true); assert.equal(V('一二三四五六七八九十一').error, 'too_long'); assert.equal(V('abcdefghijk').error, 'too_long'); });
t('非法字符', () => { for (const s of ['a b', 'hi!', '名字?', '<b>', 'emoji😀', 'こんにちは']) assert.equal(V(s).error, 'bad_char', s); });
t('黑名单', () => { for (const s of ['admin', 'ADMIN2', '管理员', 'root_x']) assert.equal(V(s).error, 'blocked', s); });

const mem = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
t('无存档', () => { const s = createSaveStore(mem()); assert.equal(s.exists(), false); assert.equal(s.load(), null); });
t('创建 / 读 / 检查点 / 清档', () => {
  const st = mem(), s = createSaveStore(st, () => new Date('2026-11-03T13:00:00Z'));
  s.create({ nickname: '灰墨', appearance: presetAppearance('preset_04_cap_backpack') });
  const raw = JSON.parse(st.getItem(SAVE_KEY));
  assert.equal(raw.version, SAVE_VERSION); assert.equal(raw.checkpoint, 'P-00'); assert.equal(raw.appearance.basePreset, 'preset_04_cap_backpack');
  assert.equal(raw.appearance.parts.acc_back, 'acc_03'); assert.equal(raw.appearance.parts.acc_head, 'acc_01'); assert.equal(raw.appearance.colors.shoe_R, '#A8645A'); assert.equal(raw.settings.volume_master, 0.8); assert.equal(raw.settings.quality, 'high');
  s.checkpoint('P-03'); assert.equal(createSaveStore(st).load().checkpoint, 'P-03');
  s.update({ appearance: presetAppearance('beanie_scarf') }); assert.equal(createSaveStore(st).load().appearance.basePreset, 'preset_05_beanie_scarf');
  assert.equal(s.unlockPart('acc_10'), true); assert.equal(s.unlockPart('acc_10'), false); assert.equal(s.unlockPart('nope'), false); assert.equal(s.unlockPart('hair_01'), false);
  const r = createSaveStore(st).load(); assert.ok(r.ownedParts.includes('acc_10')); assert.deepEqual(r.newPartsUnseen, ['acc_10']);
  s.markPartsSeen(); assert.deepEqual(createSaveStore(st).load().newPartsUnseen, []);
  s.clear(); assert.equal(st.getItem(SAVE_KEY), null); assert.equal(createSaveStore(st).exists(), false);
});
t('坏档 / 未来版本 / 修复字段', () => {
  assert.equal(parseSave('{oops'), null); assert.equal(parseSave('null'), null); assert.equal(parseSave(JSON.stringify({ version: 99, nickname: 'a' })), null);
  const p = parseSave(JSON.stringify({ version: 3, nickname: 'a', appearance: { basePreset: 'nope', parts: { top: 'shoe_01', acc_face: 'acc_01', acc_head: 'acc_02' }, colors: { top: 'red', acc_head: '#112233' }, skin: 'skin_04' }, checkpoint: 'P-99', settings: { crt_effect: false, volume_master: 5, quality: 'ultra' } }));
  assert.equal(p.appearance.basePreset, 'preset_01_default_visitor'); assert.equal(p.appearance.parts.top, 'top_01'); assert.equal(p.appearance.colors.top, '#6E7FA0');
  assert.equal(p.appearance.parts.acc_face, null, '眼镜挂点不能放帽子'); assert.equal(p.appearance.parts.acc_head, 'acc_02'); assert.equal(p.appearance.colors.acc_head, '#112233'); assert.equal(p.appearance.skin, '#B98B6A');
  assert.equal(p.checkpoint, 'P-00'); assert.equal(p.settings.crt_effect, 'off'); assert.equal(p.settings.volume_master, 1); assert.equal(p.settings.quality, 'high');
});
t('v1 旧档迁移', () => {
  const p = parseSave(JSON.stringify({ version: 1, nickname: '旧', appearance: 'hoodie_up', checkpoint: 'P-03', flags: {}, jump_count: 2, settings: { crt_effect: true }, updated_at: '2026-11-01T00:00:00Z' }));
  assert.equal(p.version, SAVE_VERSION); assert.equal(p.appearance.basePreset, 'preset_02_hoodie_up'); assert.equal(p.appearance.parts.top, 'top_02');
  assert.deepEqual(p.ownedParts.sort(), [...DEFAULT_OWNED].sort()); assert.equal(p.jump_count, 2); assert.equal(p.settings.crt_effect, 'on'); assert.equal(p.checkpoint, 'P-03');
});
t('v2 旧档迁移（V0.1 八槽 → 十槽）', () => {
  const p = parseSave(JSON.stringify({ version: 2, nickname: '二', checkpoint: 'P-04', ownedParts: ['hair_short', 'back_empty_bottle', 'face_glasses_round'], newPartsUnseen: ['back_empty_bottle'],
    appearance: { basePreset: 'preset_cap_backpack', parts: { hair: 'hair_long', head: 'head_cap_tan', face: 'face_glasses_round', top: 'top_coat_sage', bottom: 'bottom_shorts_grey', shoeL: 'shoe_boot_green', shoeR: 'shoe_sneaker_white', back: 'back_scarf', skin_color: '#CFA283', hair_color: '#3A3646' }, splitShoes: true } }));
  const a = p.appearance;
  assert.equal(a.basePreset, 'preset_04_cap_backpack'); assert.equal(a.parts.hair, 'hair_02'); assert.equal(a.parts.acc_head, 'acc_01'); assert.equal(a.parts.acc_face, 'acc_05'); assert.equal(a.parts.top, 'top_03');
  assert.equal(a.parts.bottom, 'bottom_02'); assert.equal(a.parts.shoe_L, 'shoe_02'); assert.equal(a.parts.shoe_R, 'shoe_01'); assert.equal(a.parts.acc_neck, 'acc_04'); assert.equal(a.parts.acc_back, null);
  assert.equal(a.skin, '#CFA283'); assert.equal(a.colors.hair, '#3A3646'); assert.ok(p.ownedParts.includes('acc_10')); assert.deepEqual(p.newPartsUnseen, ['acc_10']);
});
t('外观组件（07 / 07b）', () => {
  assert.equal(SLOTS.length, 10); assert.equal(PARTS.filter((x) => x.source === 'starter').length, 28);
  for (const pr of PRESETS) for (const s of SLOTS) { const v = pr.parts[s.id]; if (!v) assert.ok(s.nullable, pr.id + s.id); else { assert.ok(fits(getPart(v), s), pr.id + ' ' + s.id); assert.match(pr.colors[s.id], /^#[0-9A-F]{6}$/, pr.id + s.id); } }
  for (const pr of PRESETS) assert.notEqual(pr.parts.shoe_L + pr.colors.shoe_L, pr.parts.shoe_R + pr.colors.shoe_R, '每套左右鞋不配套');
  const a = presetAppearance('preset_03_long_hair'); assert.equal(isModified(a), false); assert.equal(describeAppearance(a), 'long_hair');
  a.parts.acc_face = 'acc_05'; assert.equal(isModified(a), true); assert.equal(describeAppearance(a), 'long_hair*');
  const b = presetAppearance('preset_01_default_visitor'); b.colors.top = '#7D9996'; assert.equal(isModified(b), true, '只换颜色也算修改');
  for (const p of PARTS) if (p.catalog === 'acc') assert.ok(['head', 'face', 'neck', 'back', 'side'].includes(p.point), p.id);
  assert.equal(DEFAULT_OWNED.includes('top_08'), false); assert.equal(DEFAULT_OWNED.includes('acc_07'), false); assert.equal(DEFAULT_OWNED.includes('acc_05'), true);
  for (let i = 0; i < 80; i++) { const r = randomAppearance(); assert.deepEqual(normalizeAppearance(r), r); assert.ok(Object.values(r.parts).every((v) => v === null || DEFAULT_OWNED.includes(v))); }
  const e = enforceOwned({ ...presetAppearance('preset_01_default_visitor'), parts: { ...presetAppearance('preset_01_default_visitor').parts, top: 'top_07' } }, DEFAULT_OWNED); assert.equal(e.parts.top, 'top_01');
  assert.equal(comboLines(presetAppearance('preset_05_beanie_scarf')).length, 8);
  assert.equal(restoreHex('#808080'), '#808080'); assert.notEqual(restoreHex('#A8645A'), '#A8645A');
});
t('组件互斥（excludes）：星纹斗篷 ⇄ 答卷披肩', () => {
  assert.ok(conflicts('acc_09', 'acc_08') && conflicts('acc_08', 'acc_09')); assert.equal(conflicts('acc_09', 'acc_04'), false);
  let a = equipPart(presetAppearance('preset_01_default_visitor'), 'acc_neck', 'acc_08'); assert.equal(a.parts.acc_neck, 'acc_08');
  a = equipPart(a, 'acc_back', 'acc_09'); assert.equal(a.parts.acc_back, 'acc_09'); assert.equal(a.parts.acc_neck, null, '穿斗篷 → 脱披肩'); assert.equal(a.colors.acc_neck, undefined);
  a = equipPart(a, 'acc_neck', 'acc_08'); assert.equal(a.parts.acc_neck, 'acc_08'); assert.equal(a.parts.acc_back, null, '穿披肩 → 脱斗篷');
  const b = equipPart(equipPart(presetAppearance('preset_05_beanie_scarf'), 'acc_back', 'acc_09'), 'acc_side', 'acc_06'); assert.equal(b.parts.acc_back, 'acc_09'); assert.equal(b.parts.acc_neck, 'acc_04', '不互斥的不动');
  const n = normalizeAppearance({ basePreset: 'preset_01_default_visitor', parts: { acc_neck: 'acc_08', acc_back: 'acc_09' } }); assert.equal(n.parts.acc_neck, 'acc_08'); assert.equal(n.parts.acc_back, null, '存档里两件同穿 → 读档时去掉后一件');
});
t('鞋子「左右同款」默认关；开 = 左复制到右；关 = 保持现状、各自可换', () => {
  for (const pr of PRESETS) assert.equal(presetAppearance(pr.id).splitShoes, true, pr.id);
  assert.equal(normalizeAppearance({ basePreset: 'preset_01_default_visitor' }).splitShoes, true);
  const a = presetAppearance('preset_01_default_visitor'); assert.notEqual(a.parts.shoe_L, a.parts.shoe_R);
  const on = setSameShoes(a, true); assert.equal(on.splitShoes, false); assert.equal(on.parts.shoe_R, a.parts.shoe_L); assert.equal(on.colors.shoe_R, a.colors.shoe_L);
  assert.equal(normalizeAppearance(on).splitShoes, false, '存档能保住开关');
  const on2 = equipPart(on, 'shoe_L', 'shoe_05'); assert.equal(on2.parts.shoe_R, 'shoe_05', '同款时换左脚带右脚');
  const off = setSameShoes(on2, false); assert.equal(off.splitShoes, true); assert.equal(off.parts.shoe_L, 'shoe_05'); assert.equal(off.parts.shoe_R, 'shoe_05', '关掉时两只保持现状');
  const off2 = equipPart(off, 'shoe_R', 'shoe_03'); assert.equal(off2.parts.shoe_R, 'shoe_03'); assert.equal(off2.parts.shoe_L, 'shoe_05', '分开后各自可换');
});
t('glb 角色配置：第 02 套全套有模型文件、默认兜帽放下', () => {
  const pub = (f) => new URL('../public/' + f, import.meta.url);
  assert.ok(fs.existsSync(pub(BODY_MODEL)), BODY_MODEL);
  for (const id of ['hair_01', 'top_02', 'bottom_02', 'shoe_01', 'shoe_06']) {
    const p = getPart(id); assert.ok(p.model, id + ' 有 model');
    const files = p.model.includes('{side}') ? ['L', 'R'].map((x) => p.model.replace('{side}', x)) : [p.model, p.modelCapfit].filter(Boolean);
    for (const f of files) assert.ok(fs.existsSync(pub(f)), f);
  }
  assert.equal(getPart('top_02').hoodUp, false, 'top_02 默认兜帽放下（V0.3）');
  const a = presetAppearance('preset_02_hoodie_up'); assert.equal(a.parts.hair, 'hair_01'); assert.equal(a.parts.top, 'top_02');
});
t('设置归一', () => { const s = normalizeSettings({ text_speed: 'warp', mouse_sensitivity: 9, quality: 'low', language: 'en' }); assert.equal(s.text_speed, 'normal'); assert.equal(s.mouse_sensitivity, 2); assert.equal(s.quality, 'low'); assert.equal(s.language, 'zh-CN'); });
console.log(`\n${n} 组全部通过`);
