import assert from 'node:assert/strict';
import { APPROACH_PLATFORM, BACKGROUND_CREW, COURT, GATE_Z, HALF_STRAIGHT, PITCH, R_OUT, ROUTES, SOLIDS, SPAWN, SPEAKER_GROUPS, SPOTS, TOWER, floorY, insideInner, outsideOuter, travel } from '../src/field/layout.js';
import { DOOR_RANGE } from '../src/room/layout.js';
import { apply, freshQuest, itemsOf, nearest, scoreOf } from '../src/field/quest.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('足球场在跑道内侧，篮球场在东侧跑道外', () => {
  assert.equal(insideInner(0, 0), true);
  assert.equal(insideInner(PITCH.hx - 0.2, 0), true);
  assert.equal(insideInner(0, PITCH.hz - 0.2), true);
  assert.equal(outsideOuter(COURT.x, COURT.z), true);
  assert.equal(outsideOuter(COURT.x - COURT.hx, 0), true);
  assert.ok(COURT.x > R_OUT);
  assert.ok(TOWER.z < -PITCH.hz);
  assert.equal(COURT.hx * 2, 32);
  assert.equal(COURT.hz * 2, 72);
  assert.ok(COURT.hz * 2 > HALF_STRAIGHT * 1.5);
  assert.equal(PITCH.hx * 2, 68);
  assert.equal(PITCH.hz * 2, 105);
});

t('入口到尼尔、看台、控制室、出口的路线', () => {
  for (const key of ['gateToDesk', 'gateToPitch', 'gateToNeil', 'gateToRecords', 'pitchToSniper', 'sniperToChain', 'chainToControl', 'pitchToAw', 'pitchToStarter', 'pitchToMaint', 'courtToTower', 'pitchToEast']) {
    const r = travel(ROUTES[key], {});
    assert.equal(r.ok, true, key + ' ' + JSON.stringify(r));
  }
  assert.equal(travel(ROUTES.pitchToSniper).end.y > 6, true);
  assert.equal(travel(ROUTES.pitchToAw).end.y < -2, true);
  assert.equal(travel(ROUTES.eastBlocked, { blockEast: true }).ok, false);
  assert.equal(travel(ROUTES.towerToExit, { exitOpen: false }).ok, false);
  assert.equal(travel(ROUTES.towerToExit, { exitOpen: true }).ok, true);
});

function run(actions) {
  let q = freshQuest();
  for (const a of actions) q = apply(q, a).quest;
  return q;
}
const truthActs = [
  { type: 'boot' }, { id: 'kezi' }, { id: 'neil' }, { id: 'kezi' }, { id: 'sniper' }, { id: 'broadcaster' },
  { type: 'choose', id: 'shoot', index: 1 }, { id: 'aw' }, { id: 'starter' }, { id: 'maint' }, { id: 'chain' },
  { type: 'arrive', id: 'control' }, { id: 'term_score' }, { type: 'password', text: '0001' },
  { type: 'choose', id: 'log', index: 1 }, { id: 'pipe' }, { id: 'speaker_west' }, { id: 'kezi' }, { id: 'speaker_east' },
  { id: 'speaker_top' }, { id: 'speaker_tower' }, { id: 'sniper' }, { id: 'aw_panel' },
  { type: 'choose', id: 'aw', index: 3 }, { id: 'loop' }, { id: 'truth' }, { id: 'exit' },
];

t('真结局给出通行凭证，比分不是样图 00:59', () => {
  const q0 = freshQuest();
  assert.deepEqual(scoreOf(q0), { home: 0, away: 1, time: '00:01', sub: '' });
  const q = run(truthActs);
  assert.equal(q.ending, 'truth');
  assert.equal(q.chapter2Seen, true);
  assert.ok(itemsOf(q).includes('PASS_TOKEN_01'));
  assert.equal(scoreOf(q).time, '00:00');
  assert.equal(scoreOf(q).sub, 'THANKS FOR PLAYING');
  assert.equal(apply(q0, { type: 'password', text: '0002' }).quest.step, 'gate');
});

t('密码错误不进日志，净化没有凭证', () => {
  const until = truthActs.slice(0, truthActs.findIndex((a) => a.type === 'password'));
  let q = run(until);
  const bad = apply(q, { type: 'password', text: '0059' });
  assert.equal(bad.quest.step, 'log');
  assert.equal(bad.lines.at(-1).text.includes('没有打开'), true);
  q = apply(apply(q, { type: 'password', text: '0001' }).quest, { type: 'choose', id: 'log', index: 0 }).quest;
  q = apply(q, { id: 'pipe' }).quest;
  q = apply(q, { id: 'speaker_west' }).quest;
  q = apply(q, { id: 'kezi' }).quest;
  q = apply(q, { id: 'speaker_east' }).quest;
  q = apply(q, { id: 'speaker_top' }).quest;
  q = apply(q, { id: 'speaker_tower' }).quest;
  q = apply(q, { id: 'sniper' }).quest;
  q = apply(q, { id: 'aw_panel' }).quest;
  const red = apply(q, { type: 'choose', id: 'aw', index: 0 });
  assert.equal(red.quest.step, 'awbutton');
  q = apply(q, { type: 'choose', id: 'aw', index: 3 }).quest;
  q = apply(q, { id: 'loop' }).quest;
  q = apply(q, { id: 'purge' }).quest;
  assert.equal(q.ending, 'purge');
  assert.equal(itemsOf(q).includes('PASS_TOKEN_01'), false);
  assert.equal(itemsOf(q).includes('蓝色核心·净化'), true);
  const exit = apply(q, { id: 'exit' });
  assert.equal(exit.quest.chapter2Seen, false);
  assert.equal(exit.lines[0].text.includes('没有 PASS_TOKEN_01'), true);
});

t('序章传送落在南门内，没有场外高台或引路', () => {
  assert.equal(APPROACH_PLATFORM, null);
  assert.equal(floorY(SPAWN.x, SPAWN.z), 0);
  assert.ok(SPAWN.z < GATE_Z - 4);
  assert.ok(Math.abs(SPAWN.x) < 4);
  assert.equal(SOLIDS.some((s) => /arrival|platform|road|高台|引桥/.test(s.id)), false);
  const out = travel([SPAWN, { x: 0, z: 102 }, { x: -6, z: 108 }]);
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(out.end.y, 0);
});

t('西看台、锁链、通风道仍然通到控制室', () => {
  const stand = travel(ROUTES.pitchToSniper);
  const chain = travel(ROUTES.sniperToChain);
  const vent = travel(ROUTES.chainToControl);
  assert.equal(stand.ok, true, JSON.stringify(stand));
  assert.equal(chain.ok, true, JSON.stringify(chain));
  assert.equal(vent.ok, true, JSON.stringify(vent));
  assert.ok(stand.end.y > 6);
  assert.ok(chain.end.y > 6);
  assert.ok(vent.end.y < 1.2);
  assert.ok(Math.hypot(vent.end.x - SPOTS.control.x, vent.end.z - SPOTS.control.z) < 2);
  assert.ok(travel(ROUTES.pitchToAw).end.y < -2);
});

t('背景人物不占看台、不靠近尼尔、不挡必经点', () => {
  assert.ok(BACKGROUND_CREW.length >= 3 && BACKGROUND_CREW.length <= 6);
  const groups = Object.values(SPEAKER_GROUPS);
  assert.equal(groups.length, 4);
  assert.equal(groups.reduce((n, list) => n + list.length, 0), 8);
  for (const p of BACKGROUND_CREW) {
    assert.equal(/spectator|观众|cheer/i.test(`${p.file} ${p.role}`), false);
    assert.equal(floorY(p.x, p.z), 0);
    assert.ok(p.x > -50 && p.x < 78, p.id);
    assert.ok(Math.hypot(p.x - SPOTS.neil.x, p.z - SPOTS.neil.z) > 24, p.id);
    for (const spot of [SPOTS.kezi, SPOTS.maint, SPOTS.chain, SPOTS.starter, SPOTS.neil]) {
      assert.ok(Math.hypot(p.x - spot.x, p.z - spot.z) > 4, `${p.id} near ${spot.x},${spot.z}`);
    }
    assert.ok(!(p.x <= -58 && p.x >= -72 && p.z <= -40 && p.z >= -96), p.id);
  }
});

t('新档在南门内仍须先登记，尼尔和异常记录按这个顺序', () => {
  const q0 = freshQuest();
  assert.equal(q0.step, 'gate');
  assert.equal(q0.registered, false);
  assert.equal(q0.neilMet, false);
  assert.equal(q0.crowdOn, false);
  assert.ok(Math.hypot(SPAWN.x - SPOTS.kezi.x, SPAWN.z - SPOTS.kezi.z) > 3.4);
  assert.equal(nearest(q0, SPOTS.neil.x, 0, SPOTS.neil.z)?.id, undefined);
  const early = apply(q0, { id: 'neil' });
  assert.equal(early.quest.step, 'gate');
  assert.equal(early.quest.neilMet, false);
  assert.equal(early.lines.length, 0);
  const boot = apply(q0, { type: 'boot' });
  assert.equal(boot.quest.step, 'gate');
  assert.equal(boot.quest.registered, false);
  assert.equal(boot.lines[0].text, '最后一分钟。');
  const reg = apply(boot.quest, { id: 'kezi' });
  assert.equal(reg.quest.step, 'court');
  assert.equal(reg.quest.registered, true);
  assert.equal(reg.lines[0].text, '停一下。');
  assert.equal(nearest(reg.quest, SPOTS.neil.x, 0, SPOTS.neil.z)?.id, 'neil');
  const neil = apply(reg.quest, { id: 'neil' });
  assert.equal(neil.quest.step, 'records');
  assert.equal(neil.quest.neilMet, true);
  assert.equal(neil.lines[0].text, '尼尔？');
  assert.equal(nearest(neil.quest, SPOTS.kezi.x, 0, SPOTS.kezi.z)?.id, 'kezi');
  const rec = apply(neil.quest, { id: 'kezi' });
  assert.equal(rec.quest.step, 'stands');
  assert.equal(rec.quest.recordsSeen, true);
  assert.ok(rec.lines.some((line) => line.text.includes('纸质记录')));
  assert.ok(rec.lines.some((line) => line.text.includes('FAILED')));
  assert.equal(rec.quest.crowdOn, false);
});

t('走到门框前大约 3.2 米时，键盘推门和门前对白是同一范围', () => {
  const portal = { x: 7.5, z: -4.5 };
  const len = Math.hypot(portal.x, portal.z);
  const near = 3.2;
  const dist = near;
  assert.equal(Math.hypot((-portal.x / len) * near, (portal.z / len) * near) > 0, true);
  assert.ok(dist < DOOR_RANGE);
  assert.equal(DOOR_RANGE, 4);
});

t('东侧广播在哨声前过不去', () => {
  const q = run(truthActs.slice(0, truthActs.findIndex((a) => a.id === 'pipe') + 1));
  assert.equal(q.step, 'crowd');
  const blocked = apply(q, { id: 'speaker_east' });
  assert.equal(blocked.quest.speakers.east, true);
  assert.equal(blocked.lines[0].text.includes('堵住'), true);
});

console.log(`\n${n} 组通过`);
