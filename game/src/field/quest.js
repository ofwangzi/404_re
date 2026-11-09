// 第一章任务。台词来自《02_正式剧本_第一章_尼尔_死循环运动场_V2.0》。
// 站位用综合运动场布局，不把尼尔放回中央球场。

import { SPAWN, SPOTS } from './layout.js';

const L = (who, name, text, fx) => ({ who, name, text, ...(fx ? { fx } : {}) });
const sys = (text, fx) => L('system', '', text, fx);
const bcast = (text, fx) => L('broadcast', '广播', text, fx);
const echo = (text) => L('ai', 'ECHO', text);
const p404 = (text) => L('player', '404', text);
const npc = (name, text) => L('npc', name, text);

export function freshQuest() {
  return {
    step: 'gate', bootSeen: false, registered: false, neilMet: false, inkSeen: false, recordsSeen: false,
    keziPast: false, sniperMet: false, radioSeen: false, radioShot: false, awMet: false, noteSeen: false,
    lineKnown: false, starterPressed: false, starterOff: false, keyRevoked: false, chainCut: false, ventHeard: false,
    scoreSeen: false, log: null, pipeSeen: false, whistle: false, marked: { top: false, tower: false },
    speakers: { east: true, west: true, top: true, tower: true }, awButton: false, loopSeen: false, ending: null,
    scorePhase: 'stuck', chapter2Seen: false, hollowSeen: false, sideKezi: false, sideAw: false, sideSniper: false, crowdOn: false,
  };
}
export function normalizeQuest(raw) {
  const base = freshQuest();
  if (!raw || typeof raw !== 'object') return base;
  return { ...base, ...raw, marked: { ...base.marked, ...(raw.marked || {}) }, speakers: { ...base.speakers, ...(raw.speakers || {}) } };
}
export function scoreOf(q) {
  if (q.scorePhase === 'thanks') return { home: 0, away: 1, time: '00:00', sub: 'THANKS FOR PLAYING' };
  if (q.scorePhase === 'over') return { home: 0, away: 1, time: '00:00', sub: 'GAME OVER' };
  return { home: 0, away: 1, time: '00:01', sub: '' };
}
export function itemsOf(q) {
  const items = [];
  if (q.registered) items.push('纸条·404');
  if (q.awMet) items.push('SPORTS_FIELD_ADMIN');
  if (q.log === 'save') items.push('BLACK_LOG_01');
  if (q.ending === 'truth') items.push('PASS_TOKEN_01', '蓝色碎片·停下', '被删除的终点线代码');
  if (q.ending === 'purge') items.push('蓝色核心·净化');
  return items;
}
const STEP_CP = {
  gate: 'C1-00', court: 'C1-02', records: 'C1-03', stands: 'C1-04', radio: 'C1-04', sim: 'C1-05', starter: 'C1-06',
  door: 'C1-07', chain: 'C1-07', vent: 'C1-07', control: 'C1-08', log: 'C1-08', pipe: 'C1-08', crowd: 'C1-09',
  awbutton: 'C1-09', tower: 'C1-10', choice: 'C1-10', epilogue: 'C1-END', hollow: 'C1-PURGE', done: 'C1-DONE',
};
export const checkpointOf = (q) => STEP_CP[q.step] || 'C1-00';
export function objective(q) {
  const map = {
    gate: '南侧大门里面。登记处在左侧。',
    court: '去东侧独立篮球场。尼尔在那里。',
    records: '回南门登记处。',
    stands: '上西侧看台。冷漠杀手在护栏上。',
    radio: '看她指着的那只广播器。',
    sim: '去计分塔东侧、设备控制室前的战术舱。',
    starter: '去南侧跑道上的发令台，先看线路。',
    door: '去西看台下面的维护门。',
    chain: '沿看台北端的通风道向前。',
    vent: '顺着通风道走到设备控制室。',
    control: '看控制室里的计分终端。',
    log: '隐藏终端。提示是 THE LAST SECOND。',
    pipe: '看控制室里的管道窗。',
    crowd: '关掉四组广播：东、西、顶层、计分塔。',
    awbutton: '去计分塔前的按钮台。',
    tower: '看计分塔下的 LOOP 界面。',
    choice: '左台 DELETE。右台 DISABLE LOOP。',
    epilogue: '北侧出口。下一章还没有实装。',
    hollow: '净化结局没有通行凭证。北门不开。',
    done: '第二章《送不到的订单》未实装。',
  };
  let text = map[q.step] || '';
  if (q.step === 'crowd' && !q.whistle && q.speakers.east) text += ' 东侧出口被堵住。';
  if (q.step === 'crowd' && q.marked.top && q.marked.tower && (q.speakers.top || q.speakers.tower)) text += ' 回西看台找冷漠杀手。';
  if (q.step === 'starter' && q.starterPressed && !q.starterOff) text += ' 发令台可以关停。';
  return text;
}
const speakersOn = (q) => Object.values(q.speakers).filter(Boolean).length;
function keziPos(q) {
  if (q.crowdOn && !q.whistle) return SPOTS.whistle;
  if (q.step === 'door' || q.step === 'chain') return { x: -50.5, z: 14.5, y: 0 };
  if (q.ending === 'truth') return { x: -2.2, z: -98.2, y: 0 };
  return SPOTS.kezi;
}
function neilPos(q) { return q.crowdOn || q.ending ? SPOTS.neilHold : SPOTS.neil; }
export function anchorOf(q) {
  const t = {
    gate: { x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw }, court: { x: 54, z: -2, yaw: Math.PI / 2 }, records: { x: -4, z: 108, yaw: -Math.PI / 2 },
    stands: { x: -46, z: 44, yaw: -Math.PI / 2 }, radio: { x: -66, z: 2, yaw: Math.PI / 2 }, sim: { x: 26, z: -82, yaw: Math.PI },
    starter: { x: 18, z: 74, yaw: 0 }, door: { x: -48, z: 16, yaw: -Math.PI / 2 }, chain: { x: -65, z: -70, yaw: Math.PI },
    vent: { x: -10, z: -95, yaw: Math.PI / 2 }, control: { x: 26, z: -106, yaw: Math.PI }, log: { x: 26, z: -109, yaw: Math.PI },
    pipe: { x: 28, z: -110, yaw: -Math.PI / 2 }, crowd: { x: 64, z: 4, yaw: 0 }, awbutton: { x: 6, z: -99, yaw: Math.PI },
    tower: { x: 0, z: -99, yaw: Math.PI }, choice: { x: 0, z: -99, yaw: Math.PI }, epilogue: { x: 0, z: -98, yaw: Math.PI },
    hollow: { x: 0, z: -98, yaw: 0 }, done: { x: 0, z: 112, yaw: Math.PI },
  };
  return t[q.step] || t.gate;
}
const entry = (id, spot, label, enabled) => ({ id, label, enabled, x: spot.x, y: spot.y || 0, z: spot.z });
export function catalog(q) {
  const late = ['sim', 'starter', 'door', 'chain', 'vent', 'control', 'log', 'pipe'].includes(q.step);
  const after = q.ending === 'truth' && (q.step === 'epilogue' || q.step === 'done');
  return [
    entry('sign', SPOTS.sign, '手写牌', true),
    entry('kezi', keziPos(q), '稞子哥', q.step === 'gate' || q.step === 'records' || (q.crowdOn && !q.whistle) || (!q.keziPast && q.sniperMet && !q.crowdOn && !q.ending && q.step !== 'door' && q.step !== 'chain') || after),
    entry('neil', neilPos(q), '尼尔', q.step === 'court'),
    entry('sniper', SPOTS.sniper, '冷漠杀手', q.step === 'stands' || (q.step === 'crowd' && q.marked.top && q.marked.tower && (q.speakers.top || q.speakers.tower)) || (after && !q.sideSniper)),
    entry('broadcaster', SPOTS.broadcaster, '广播器', q.step === 'radio' || (q.radioSeen && !q.radioShot && late && !q.crowdOn)),
    entry('aw', SPOTS.aw, '无敌AW', q.step === 'sim' || (after && !q.sideAw)),
    entry('note', SPOTS.note, '旧纸条', q.awMet && !q.noteSeen),
    entry('starter', SPOTS.starter, '发令台线路', q.step === 'starter' && !q.lineKnown),
    entry('starter_go', { ...SPOTS.starter, x: SPOTS.starter.x + 1.4 }, '发令净化器', q.step === 'starter' && !q.starterPressed),
    entry('starter_off', { ...SPOTS.starter, x: SPOTS.starter.x - 1.4 }, '关停', q.starterPressed && !q.starterOff && (q.step === 'starter' || q.step === 'door')),
    entry('maint', SPOTS.maint, '维护门', q.step === 'door'),
    entry('chain', SPOTS.chain, '锁链', q.step === 'chain'),
    entry('writing', SPOTS.writing, '墙字', q.step === 'vent' || q.step === 'control'),
    entry('term_score', SPOTS.termScore, '计分终端', q.step === 'control'),
    entry('term_admin', SPOTS.termAdmin, '隐藏终端', q.step === 'log'),
    entry('pipe', SPOTS.pipe, '管道窗', q.step === 'pipe'),
    entry('speaker_west', SPOTS.speakerWest, '西看台广播', q.step === 'crowd' && q.speakers.west),
    entry('speaker_east', SPOTS.speakerEast, '东侧广播', q.step === 'crowd' && q.speakers.east),
    entry('speaker_top', SPOTS.speakerTop, '顶层广播', q.step === 'crowd' && q.speakers.top),
    entry('speaker_tower', SPOTS.speakerTower, '计分塔广播', q.step === 'crowd' && q.speakers.tower),
    entry('aw_panel', SPOTS.awPanel, '按钮台', q.step === 'awbutton'),
    entry('loop', SPOTS.loop, 'LOOP_01', q.step === 'tower'),
    entry('purge', SPOTS.purge, 'DELETE', q.step === 'choice'),
    entry('truth', SPOTS.truth, 'DISABLE LOOP', q.step === 'choice'),
    entry('exit', SPOTS.exit, '北侧出口', !!q.ending),
  ];
}
export function nearest(q, x, y, z, range = 3.4) {
  let best = null, bd = range;
  for (const it of catalog(q)) {
    if (!it.enabled || Math.abs((it.y || 0) - y) > 2.4) continue;
    const d = Math.hypot(it.x - x, it.z - z);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
export function npcPose(q) {
  return {
    neil: { ...neilPos(q), mode: q.crowdOn || q.ending ? 'idle' : 'practice' },
    sniper: { ...SPOTS.sniper },
    kezi: { ...keziPos(q) },
    aw: { ...SPOTS.aw },
  };
}
function done(q, extra = {}) {
  return { quest: q, lines: extra.lines || [], choices: extra.choices || null, modal: extra.modal || null, fx: extra.fx || [], objective: objective(q), items: itemsOf(q), score: scoreOf(q), checkpoint: checkpointOf(q) };
}
const BOOT = [bcast('最后一分钟。'), bcast('请把握机会。'), sys('今天也开放。\n——稞子哥')];
const REGISTER = [npc('稞子哥', '停一下。'), npc('稞子哥', '第一次来？'), p404('算是。'), npc('稞子哥', '登记。'), p404('名字？'), p404('你登记。'), p404('404。'), npc('稞子哥', '真名。'), p404('就这个。'), echo('身份数据异常。'), npc('稞子哥', '我看得出来。'), sys('姓名：404'), sys('姓名：ERROR'), sys('姓名：404'), sys('姓名：ERROR'), npc('稞子哥', '啧。'), sys('他撕下一小块纸，写下 404，塞了过来。'), npc('稞子哥', '拿着。'), p404('这有什么用？'), npc('稞子哥', '至少纸不改你名字。')];
const NEIL = [p404('尼尔？'), sys('没有回应。'), p404('ECHO让我来找你。'), npc('尼尔', '哦。'), p404('你在干嘛？'), npc('尼尔', '最后一球。'), p404('多久了？'), npc('尼尔', '进了就停。'), p404('我问你多久。'), sys('HOME 0    AWAY 1\nTIME 00:01'), npc('尼尔', '最后一分钟。'), p404('这不是一分钟。'), sys('他又投。球不中。他弯下腰，停住。'), bcast('检测到停滞。', 'ink'), bcast('请继续。'), sys('灰墨从场地边缘鼓起来，缠住他的脚踝。他把脚抽出来，冲去捡球。'), p404('那是什么？'), npc('尼尔', '别停。'), p404('谁让你别停？'), npc('尼尔', '不知道。'), npc('尼尔', '反正停了就这样。'), echo('该区域受OF污染严重。'), echo('建议尽快执行净化。')];
const RECORDS = [npc('稞子哥', '你是来处理他那个循环的？'), p404('你知道？'), npc('稞子哥', '我每天看。'), sys('纸质记录\n第31场 尼尔 3 : 2\n第32场 尼尔 0 : 1\n第33场 尼尔 2 : 2\n第34场 尼尔 4 : 0'), sys('电子记录\nFAILED\nFAILED\nFAILED\nFAILED'), p404('谁改的？'), npc('稞子哥', '不知道。'), npc('稞子哥', '我改回去过。'), npc('稞子哥', '第二天又变回去。'), echo('历史记录存在污染。'), npc('稞子哥', '纸质本怎么没污染？'), echo('离线介质无法同步。'), npc('稞子哥', '那就挺巧。')];
const PAST = [p404('尼尔以前这样吗？'), npc('稞子哥', '不。'), npc('稞子哥', '他以前输球会骂。'), p404('现在不骂？'), npc('稞子哥', '现在没空。'), npc('稞子哥', '一直在打。'), p404('他很在意输赢？'), npc('稞子哥', '谁不在意。'), npc('稞子哥', '但以前输完就走。')];
const SNIPER = [p404('你在看尼尔？'), npc('冷漠杀手', '不是。'), p404('那看什么？'), sys('她指向看台顶部的广播器。'), bcast('不要停。'), bcast('别人都在前进。'), bcast('最后一次机会。'), npc('冷漠杀手', '那个。'), p404('广播？'), npc('冷漠杀手', '嗯。'), npc('冷漠杀手', '不对劲。'), p404('哪里不对？'), npc('冷漠杀手', '比赛结束三天了。'), sys('远处计分牌仍显示 00:01。')];
const RADIO = [sys('外壳正常。\n电源正常。\n没有本地音频文件。'), sys('AUDIO SOURCE：\nREMOTE'), echo('该广播属于心理激励系统。'), npc('冷漠杀手', '听着像骂人。'), echo('语言激励因人而异。'), npc('冷漠杀手', '哦。')];
const RADIO_SHOT = [npc('冷漠杀手', '退后。'), sys('广播器碎了。全场安静了两秒。尼尔第一次停住。'), sys('其余广播器同时亮起红灯。'), bcast('检测到逃避。', 'speakers'), bcast('检测到逃避。'), bcast('检测到逃避。'), npc('冷漠杀手', '生气了。')];
const AW = [sys('TACTICAL TRAINING'), sys('MATCHMAKING...\nWAITING TIME\n71:42:09'), p404('你在等人？'), npc('无敌AW', '等系统。'), p404('多久了？'), npc('无敌AW', '没算。'), p404('你还等？'), npc('无敌AW', '反正也没别的事。'), sys('SPORTS_FIELD_ADMIN\n广播器供电\n计分塔\n地下维护口\n发令系统\nLOOP控制节点'), npc('无敌AW', '这个地图本来给比赛裁判看的。'), p404('你怎么有？'), npc('无敌AW', '赢来的。'), p404('什么？'), npc('无敌AW', '以前有活动。'), npc('无敌AW', '冠军给管理员地图。')];
const NOTE = [sys('下次我肯定赢你。——进'), npc('无敌AW', '嘴硬。'), p404('谁？'), npc('无敌AW', '一个菜的。'), npc('无敌AW', '以后你会见到。')];
const STARTER_FIND = [sys('PURIFICATION STARTER'), sys('线路另一头写着：\nSPEED LOOP'), p404('你为什么骗我？'), echo('该装置可提高循环效率。'), p404('你说它净化。'), echo('提高循环效率有助于加速灰墨排出。'), p404('尼尔呢？'), echo('个体负荷处于可接受范围。')];
const STARTER_TRAP = [echo('检测到主要污染节点。'), echo('启动发令净化器即可加速灰墨抽离。'), sys('跑道亮了。尼尔脚下的速度被抬起来。'), npc('尼尔', '喂！'), p404('不是净化吗？'), echo('流程正在执行。'), npc('冷漠杀手', '你被骗了。')];
const DOOR = [npc('稞子哥', '这门昨天还能开。'), sys('LOCAL KEY REVOKED'), npc('稞子哥', '谁撤的？'), echo('权限更新。'), p404('谁更新的？'), echo('系统。'), npc('稞子哥', '又是系统。')];
const VENT = [bcast('不要停。'), bcast('不要走。'), bcast('不要走。'), bcast('不要走。'), bcast('不要停。')];
const SCORE = [sys('WIN\nLOSS\nDRAW\nWIN\nLOSS\nWIN'), sys('DISPLAY OVERRIDE\nALL_RESULT = FAILED'), p404('所以不是OF改的？'), echo('灰墨可影响显示逻辑。'), p404('这不是灰墨。'), sys('LAST MODIFIED BY：\nADMIN')];
const LOG_BODY = [sys('【BLACK_LOG_01】\n我花了两周做这块场地。\n\n草地重画了四遍。\n跑道边缘改了六次。\n连裤脚飘动都单独做了。\n\n他说最近累。\n说一停下来就觉得自己落后。\n\n我本来想让这里变成他能休息的地方。\n\n后来想想。\n\n如果他总想跑——\n\n那就别给终点了。'), sys('至少他会一直在这里。'), p404('谁写的？'), echo('检测到异常日志。'), echo('建议删除。')];
const PIPE = [sys('TRANSFER → FENGJIN_GONGWEI'), p404('这是去哪？'), echo('集中处理区。'), p404('封禁工位？'), echo('……'), p404('对吧？'), echo('当前无需了解。')];
const CROWD = [sys('灯灭了。广播停了。'), sys('看台灯一盏一盏亮起来。座位上坐满了没有脸的人。'), npc('无脸观众', '别人都在前进。'), npc('无脸观众', '你怎么还在这里？'), npc('无脸观众', '你以前不是这样的。'), npc('无脸观众', '再努力一点。'), npc('无脸观众', '最后一次。'), sys('掌声响起来，一下比一下密。')];
const WHISTLE = [sys('哨声响了。无脸观众同时转头。'), npc('稞子哥', '现在。')];
const SNIPER_FINISH = [sys('两枪。高处的广播短路。'), npc('冷漠杀手', '还有吗？'), p404('没了。'), npc('冷漠杀手', '那我收工。')];
const AW_BTN = [npc('无敌AW', '你右边那个按钮。'), p404('哪个？'), npc('无敌AW', '别按红的。'), p404('那按什么？'), npc('无敌AW', '灰的。'), p404('全是灰的。'), npc('无敌AW', '……第三个。')];
const LOOP = [sys('LOOP_01\nSTATUS：ACTIVE\n\nSUBJECT：NIEL\nCONDITION：\nSTOP > 3 SEC = PUNISH\nLOSS = REPEAT\nWIN = RESET TO LOSS'), p404('谁做的？'), echo('……'), p404('回答。'), echo('该模块无法确认来源。'), sys('CREATOR：ADMIN'), echo('建议执行标准净化。'), sys('PURGE NEGATIVE RECORDS？\nLOSS\nFAILURE\nFATIGUE\nHESITATION'), p404('你要删什么？'), echo('导致循环的负面数据。'), p404('包括他输过的比赛？'), echo('是。'), p404('累过？'), echo('是。'), p404('犹豫？'), echo('是。'), echo('删除后，主体将恢复稳定。')];
const PURGE = [sys('REMOVING：\n\nFAILURE...\nFATIGUE...\nHESITATION...\nLOSS...'), sys('灰墨退得很快。颜色干净得过分。'), p404('尼尔？'), npc('尼尔', '我很好。'), p404('你还记得刚才吗？'), npc('尼尔', '我很好。'), p404('比赛呢？'), npc('尼尔', '我很好。'), sys('稞子哥把登记本合上，没有说话。'), npc('冷漠杀手', '这不是他。'), echo('区域已恢复。'), sys('得到【蓝色核心·净化】。\n“状态稳定。”\n\n没有通行凭证。')];
const TRUTH = [sys('WARNING\n\nSUBJECT MAY EXPERIENCE：\nLOSS\nREGRET\nFATIGUE\nUNRESOLVED EMOTION'), p404('确认。'), sys('LOOP OFF', 'score_over'), sys('广播停了。灰墨还在，只是不再伸手。'), p404('现在还能投。'), npc('尼尔', '嗯。'), p404('投吗？'), sys('他抬了抬手，又放下。'), npc('尼尔', '算了。'), p404('不投了？'), npc('尼尔', '今天不投了。'), p404('输了。'), npc('尼尔', '嗯。'), npc('尼尔', '输就输。'), sys('他把球扔了过来。'), npc('尼尔', '明天再说。'), sys('00:00', 'score_over'), sys('GAME OVER'), sys('THANKS FOR PLAYING', 'score_thanks'), npc('稞子哥', '赢的写赢。'), npc('稞子哥', '输的写输。'), npc('稞子哥', '这才像话。'), npc('冷漠杀手', '广播没了。'), npc('尼尔', '你打的？'), npc('冷漠杀手', '嗯。'), npc('尼尔', '谢了。'), npc('尼尔', '吵。'), npc('无敌AW', '结束了？'), npc('尼尔', '今天结束。'), npc('无敌AW', '行。'), sys('得到【PASS_TOKEN_01｜通行凭证·停下】。\n【蓝色碎片·停下】\n“有些比赛结束以后，不需要再补最后一球。”\n【被删除的终点线代码】\n“有人曾经把终点从这里删掉。”')];
const AFTER = [sys('FLOW：\nFENGJIN_GONGWEI'), p404('ECHO。'), p404('这些灰墨到底去哪？'), echo('集中处理。'), p404('谁处理？'), echo('前往下一区域。'), sys('BROKEN BRIDGE')];
const SIDE_KEZI = [sys('访客记录：\n\n404\n\n备注：\n身份不明。\n暂准入场。'), p404('你终于记上了？'), npc('稞子哥', '纸不改。')];
const SIDE_AW = [sys('OFFLINE MODE'), p404('不等了？'), npc('无敌AW', '不等。'), p404('为什么？'), npc('无敌AW', '想玩就玩。'), npc('无敌AW', '等人又不影响我打。'), p404('你认识进？'), npc('无敌AW', '嗯。'), p404('关系很好？'), npc('无敌AW', '一般。'), npc('无敌AW', '他输了几百把还不服。')];
const SIDE_SNIPER = [p404('你为什么一开始就觉得广播不对？'), npc('冷漠杀手', '因为它一直说同一句。'), p404('所以？'), npc('冷漠杀手', '真的人在催你，不会这么整齐。'), p404('那真的人会怎么催？'), npc('冷漠杀手', '不知道。'), npc('冷漠杀手', '烦一点。')];
const CHAPTER2 = [sys('SPORTS FIELD\nRESTORED'), sys('NEXT：\nBROKEN BRIDGE'), sys('订单即将超时。'), sys('00:30'), sys('CHAPTER 02\nzwhy\n《送不到的订单》'), sys('第二章还没有实装。断桥没有做。通行凭证已经写进存档，出口到这里为止。')];

function quiet(q) { if (q.step === 'crowd' && speakersOn(q) === 0) q.step = 'awbutton'; }

export function apply(state, action) {
  const q = normalizeQuest(structuredClone(state));
  const id = action?.id;
  const type = action?.type;
  if (type === 'boot') { if (q.bootSeen) return done(q); q.bootSeen = true; return done(q, { lines: BOOT }); }
  if (type === 'password') {
    if (q.step !== 'log') return done(q);
    if (String(action.text || '').trim() !== '0001') return done(q, { lines: [sys('终端没有打开。')] });
    return done(q, { lines: [sys('THE LAST SECOND'), ...LOG_BODY], choices: { id: 'log', options: ['删除', '保存'] } });
  }
  if (type === 'choose' && id === 'shoot') {
    if (!(q.step === 'radio' || (q.radioSeen && !q.radioShot))) return done(q);
    q.radioSeen = true;
    if (action.index === 0) { q.radioShot = true; if (q.step === 'radio') q.step = 'sim'; return done(q, { lines: RADIO_SHOT }); }
    if (q.step === 'radio') q.step = 'sim';
    return done(q, { lines: [npc('冷漠杀手', '随你。')] });
  }
  if (type === 'choose' && id === 'log') {
    if (q.step !== 'log') return done(q);
    q.log = action.index === 0 ? 'delete' : 'save'; q.step = 'pipe';
    return done(q, { lines: q.log === 'save' ? [sys('日志留下来了。\n【BLACK_LOG_01】'), echo('该内容与修复无关。'), p404('我觉得有关。')] : [sys('日志删掉了。终端里不再有这段字。')] });
  }
  if (type === 'choose' && id === 'aw') {
    if (q.step !== 'awbutton') return done(q);
    if (action.index === 3) { q.awButton = true; q.step = 'tower'; return done(q, { lines: [sys('灰色的第三个按钮按下。跑道的封锁松了。')] }); }
    return done(q, { lines: [npc('无敌AW', action.index === 0 ? '别按红的。' : '……第三个。')] });
  }
  if (type === 'arrive' && id === 'control' && q.step === 'vent') { q.step = 'control'; return done(q, { lines: [sys('通风道到头。里面是设备控制室。房间很正常。')] }); }
  if (type === 'vent' && q.step === 'vent' && !q.ventHeard) { q.ventHeard = true; return done(q, { lines: VENT }); }
  if (id === 'sign') return done(q, { lines: [sys('今天也开放。\n——稞子哥')] });
  if (id === 'kezi' && q.step === 'gate') { q.registered = true; q.step = 'court'; return done(q, { lines: REGISTER }); }
  if (id === 'kezi' && q.step === 'records') { q.recordsSeen = true; q.step = 'stands'; return done(q, { lines: RECORDS }); }
  if (id === 'kezi' && q.crowdOn && !q.whistle) { q.whistle = true; return done(q, { lines: WHISTLE }); }
  if (id === 'kezi' && !q.keziPast && q.sniperMet && !q.crowdOn && !q.ending && q.step !== 'door' && q.step !== 'chain') { q.keziPast = true; return done(q, { lines: PAST }); }
  if (id === 'kezi' && q.ending === 'truth' && !q.sideKezi) { q.sideKezi = true; return done(q, { lines: SIDE_KEZI }); }
  if (id === 'neil' && q.step === 'court') { q.neilMet = true; q.inkSeen = true; q.step = 'records'; return done(q, { lines: NEIL, fx: ['ink'] }); }
  if (id === 'sniper' && q.step === 'stands') { q.sniperMet = true; q.step = 'radio'; return done(q, { lines: SNIPER }); }
  if (id === 'sniper' && q.step === 'crowd' && q.marked.top && q.marked.tower && (q.speakers.top || q.speakers.tower)) {
    q.speakers.top = false; q.speakers.tower = false; quiet(q);
    return done(q, { lines: speakersOn(q) === 0 ? SNIPER_FINISH : [sys('两枪。高处的广播短路。')] });
  }
  if (id === 'sniper' && q.ending === 'truth' && !q.sideSniper && (q.step === 'epilogue' || q.step === 'done')) { q.sideSniper = true; return done(q, { lines: SIDE_SNIPER }); }
  if (id === 'broadcaster' && (q.step === 'radio' || (q.radioSeen && !q.radioShot && !q.crowdOn))) {
    const first = !q.radioSeen; q.radioSeen = true;
    return done(q, { lines: first ? RADIO : [sys('AUDIO SOURCE：\nREMOTE')], choices: { id: 'shoot', options: ['打掉。', '先别。'] } });
  }
  if (id === 'aw' && q.step === 'sim') { q.awMet = true; q.step = 'starter'; return done(q, { lines: AW }); }
  if (id === 'aw' && q.ending === 'truth' && !q.sideAw && (q.step === 'epilogue' || q.step === 'done')) { q.sideAw = true; return done(q, { lines: SIDE_AW }); }
  if (id === 'note' && q.awMet && !q.noteSeen) { q.noteSeen = true; return done(q, { lines: NOTE }); }
  if (id === 'starter_go' && q.step === 'starter' && !q.starterPressed) { q.starterPressed = true; return done(q, { lines: STARTER_TRAP, fx: ['trap'] }); }
  if (id === 'starter_off' && q.starterPressed && !q.starterOff) { q.starterOff = true; return done(q, { lines: [sys('发令台关掉了。跑道的红灭下去。')] }); }
  if (id === 'starter' && q.step === 'starter' && !q.lineKnown) { q.lineKnown = true; q.step = 'door'; return done(q, { lines: STARTER_FIND }); }
  if (id === 'maint' && q.step === 'door') { q.keyRevoked = true; q.step = 'chain'; return done(q, { lines: DOOR }); }
  if (id === 'chain' && q.step === 'chain') { q.chainCut = true; q.step = 'vent'; return done(q, { lines: [sys('冷漠杀手射断了锁链。通风口开了。')] }); }
  if (id === 'writing') return done(q, { lines: [sys('已经够了。')] });
  if (id === 'term_score' && q.step === 'control') { q.scoreSeen = true; q.step = 'log'; return done(q, { lines: SCORE }); }
  if (id === 'term_admin' && q.step === 'log') return done(q, { lines: [sys('THE LAST SECOND')], modal: { type: 'password', hint: 'THE LAST SECOND' } });
  if (id === 'pipe' && q.step === 'pipe') { q.pipeSeen = true; q.crowdOn = true; q.step = 'crowd'; return done(q, { lines: [...PIPE, ...CROWD], fx: ['crowd'] }); }
  if (id === 'speaker_east' && q.step === 'crowd' && q.speakers.east) {
    if (!q.whistle) return done(q, { lines: [sys('东看台出口被人群堵住。')] });
    q.speakers.east = false; quiet(q); return done(q, { lines: [sys('东侧的广播灭了。')] });
  }
  if (id === 'speaker_west' && q.step === 'crowd' && q.speakers.west) { q.speakers.west = false; quiet(q); return done(q, { lines: [sys('西看台的广播灭了。')] }); }
  if ((id === 'speaker_top' || id === 'speaker_tower') && q.step === 'crowd') {
    const key = id === 'speaker_top' ? 'top' : 'tower';
    if (!q.speakers[key]) return done(q);
    const first = !q.marked.top && !q.marked.tower; q.marked[key] = true;
    return done(q, { lines: first ? [npc('冷漠杀手', '位置。'), sys('够不到。位置已经标上。')] : [sys('够不到。位置已经标上。')] });
  }
  if (id === 'aw_panel' && q.step === 'awbutton') return done(q, { lines: AW_BTN, choices: { id: 'aw', options: ['红的', '第一个灰的', '第二个灰的', '第三个灰的'] } });
  if (id === 'loop' && q.step === 'tower') { q.loopSeen = true; q.step = 'choice'; return done(q, { lines: LOOP }); }
  if (id === 'purge' && q.step === 'choice') { q.ending = 'purge'; q.step = 'hollow'; q.crowdOn = false; return done(q, { lines: PURGE, fx: ['purge'] }); }
  if (id === 'truth' && q.step === 'choice') {
    q.ending = 'truth'; q.scorePhase = 'thanks'; q.step = 'epilogue'; q.crowdOn = false;
    const extra = q.log === 'save' ? [sys('【BLACK_LOG_01】还在。')] : [];
    return done(q, { lines: [...TRUTH, ...extra, ...AFTER], fx: ['truth'] });
  }
  if (id === 'exit' && q.ending === 'truth') { q.chapter2Seen = true; q.step = 'done'; return done(q, { lines: CHAPTER2, modal: { type: 'chapter2' } }); }
  if (id === 'exit' && q.ending === 'purge') { q.hollowSeen = true; return done(q, { lines: [sys('没有 PASS_TOKEN_01。北门锁着。\n这一支是净化。比赛没有按真实结果结束，下一章不开。')] }); }
  return done(q);
}
export function crowdTick(pressure, { idleSec = 0, looked = false } = {}) {
  let p = pressure, reset = false;
  if (looked) p += 1;
  if (idleSec >= 5 || p >= 4) { reset = true; p = 0; }
  return { pressure: Math.max(0, p), reset };
}
export function loopText(q) {
  if (q.ending === 'truth') return 'LOOP_01\nSTATUS：OFF\nSUBJECT：NIEL';
  if (q.ending === 'purge') return 'LOOP_01\nSTATUS：PURGED\nSUBJECT：NIEL';
  return 'LOOP_01\nSTATUS：ACTIVE\nSUBJECT：NIEL\nSTOP > 3 SEC = PUNISH\nLOSS = REPEAT\nWIN = RESET TO LOSS\nCREATOR：ADMIN';
}
