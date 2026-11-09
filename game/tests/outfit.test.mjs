import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { OUTFIT_STYLES, OUTFIT_BASE_IDS, OUTFIT_LOCKED_IDS, OUTFIT_PRESETS, OUTFIT_LOCKED_TITLE, OUTFIT_LOCKED_HINT, DEFAULT_OWNED_STYLES, DEFAULT_OUTFIT_ID } from '../src/sys/appearanceData.js';
import { canonStyleId, outfitPresetId, normalizeAppearance, presetAppearance, getPreset, describeAppearance, PRESETS } from '../src/sys/appearance.js';
import { createSaveStore, parseSave, SAVE_KEY } from '../src/sys/save.js';
import { NIEL_URL, SNIPER_URL, resolveHips, holderYaw, MODEL_REST_YAW } from '../src/field/actors.js';
import { npcPose, freshQuest } from '../src/field/quest.js';
import { SPOTS } from '../src/field/layout.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const pub = (file) => new URL('../public/' + file, import.meta.url);
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

t('套装编号不随显示顺序改写，基础五套排前面', () => {
  assert.deepEqual(OUTFIT_STYLES.map((s) => s.id), ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
  assert.deepEqual(OUTFIT_BASE_IDS, ['01', '02', '03', '04', '08']);
  assert.deepEqual(OUTFIT_LOCKED_IDS, ['05', '06', '07', '09', '10']);
  assert.deepEqual(DEFAULT_OWNED_STYLES, OUTFIT_BASE_IDS);
  assert.equal(OUTFIT_STYLES.find((s) => s.id === '08').name, '暖冬来信');
  assert.equal(OUTFIT_LOCKED_TITLE, '未解锁套装');
  assert.equal(OUTFIT_LOCKED_HINT, '在世界中解锁');
  assert.equal(OUTFIT_PRESETS.length, 20);
  for (const p of OUTFIT_PRESETS) {
    assert.equal(p.id, `meshy_${p.style}_${p.sex}`);
    assert.equal(p.model, `char/meshy/${p.style}_${p.sex}.glb`);
    assert.ok(fs.existsSync(pub(p.model)), p.model);
    assert.ok(fs.existsSync(pub(p.thumb)), p.thumb);
  }
});

t('普通入口保存 Meshy 套装，旧组件档仍能读', () => {
  assert.equal(PRESETS[0].id, 'preset_01_default_visitor');
  const look = normalizeAppearance('meshy_08_female');
  assert.equal(look.basePreset, 'meshy_08_female');
  assert.equal(look.style, '08');
  assert.equal(look.sex, 'female');
  assert.equal(getPreset(look.basePreset).model, 'char/meshy/08_female.glb');
  assert.equal(describeAppearance(look), '暖冬来信·女');
  assert.equal(normalizeAppearance('nope').basePreset, 'preset_01_default_visitor');
  assert.equal(normalizeAppearance({ basePreset: 'preset_02_hoodie_up' }).parts.top, 'top_02');
  const st = mem();
  const s = createSaveStore(st, () => new Date('2026-11-08T14:00:00Z'));
  s.create({ nickname: '灰墨', appearance: presetAppearance(DEFAULT_OUTFIT_ID), checkpoint: 'P-00' });
  assert.equal(s.unlockStyle('05'), true);
  assert.equal(s.unlockStyle('meshy_05_female'), false);
  assert.equal(s.unlockStyle('meshy_10_male'), true);
  assert.equal(s.unlockStyle('11'), false);
  s.checkpoint('C1-04');
  const again = createSaveStore(st).load();
  assert.equal(again.nickname, '灰墨');
  assert.equal(again.appearance.basePreset, 'meshy_01_male');
  assert.equal(again.checkpoint, 'C1-04');
  assert.deepEqual(again.ownedStyles, ['01', '02', '03', '04', '08', '05', '10']);
  assert.equal(SAVE_KEY, 'grey_ink_404.save');
  const raw = JSON.parse(st.getItem(SAVE_KEY));
  assert.equal(raw.appearance.basePreset, 'meshy_01_male');
});

t('旧档没有套装字段时补上基础五套；已经穿上的编号保留', () => {
  const plain = parseSave(JSON.stringify({ version: 3, nickname: '旧', appearance: { basePreset: 'preset_01_default_visitor', parts: {} }, checkpoint: 'P-03' }));
  assert.deepEqual(plain.ownedStyles, ['01', '02', '03', '04', '08']);
  assert.equal(plain.appearance.basePreset, 'preset_01_default_visitor');
  const worn = parseSave(JSON.stringify({ version: 3, nickname: '旧', appearance: 'meshy_07_male', checkpoint: 'C1-02' }));
  assert.equal(worn.appearance.basePreset, 'meshy_07_male');
  assert.ok(worn.ownedStyles.includes('07'));
  assert.equal(canonStyleId('meshy_09_female'), '09');
  assert.equal(outfitPresetId('09', 'female'), 'meshy_09_female');
  assert.equal(outfitPresetId('09', 'male'), 'meshy_09_male');
});

t('第一章只接尼尔和冷漠杀手，占位交互点不改', () => {
  assert.match(decodeURIComponent(NIEL_URL), /npc\/主线\/信仰尼尔\.glb$/);
  assert.match(decodeURIComponent(SNIPER_URL), /npc\/彩蛋\/冷漠杀手\.glb$/);
  const src = fs.readFileSync(new URL('../src/field/actors.js', import.meta.url), 'utf8');
  for (const name of ['zwhy', '小小马', '我在加班', '周潇齐', '周箫齐', '老张']) assert.equal(src.includes(name), false, name);
  assert.match(src, /import\.meta\.env\?\.BASE_URL/);
  const hips = resolveHips({ traverse(fn) { fn({ name: 'mixamorigHips' }); fn({ name: 'mixamorigHead' }); } });
  assert.equal(hips.name, 'mixamorigHips');
  assert.equal(resolveHips({ traverse(fn) { fn({ name: 'mixamorig:Hips' }); } }).name, 'mixamorig:Hips');
  const yaw = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  assert.ok(yaw(holderYaw(Math.PI), -Math.PI / 2) < 1e-6);
  assert.ok(yaw(holderYaw(Math.PI / 2), Math.PI) < 1e-6);
  assert.equal(MODEL_REST_YAW, -Math.PI / 2);
  const pose = npcPose(freshQuest());
  assert.equal(pose.neil.x, SPOTS.neil.x);
  assert.equal(pose.neil.z, SPOTS.neil.z);
  assert.equal(pose.sniper.x, SPOTS.sniper.x);
  assert.equal(pose.sniper.y, SPOTS.sniper.y);
  assert.equal(pose.kezi.x, SPOTS.kezi.x);
  assert.equal(pose.aw.x, SPOTS.aw.x);
});

t('运行副本和美术目录里的两套 Tripo 是同一文件', () => {
  const pairs = [
    ['npc/主线/信仰尼尔.glb', '../../art/models/npc/信仰尼尔.glb'],
  ];
  for (const [runtime, art] of pairs) {
    const a = pub(runtime);
    const b = new URL(art, import.meta.url);
    const magic = fs.readFileSync(a).subarray(0, 4).toString('utf8');
    assert.equal(magic, 'glTF', runtime);
    assert.equal(sha(a), sha(b), runtime);
  }
});

console.log(`\n${n} 组通过`);
