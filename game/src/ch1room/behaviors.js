// U1-02 §2.3 / §2.4 / §1：NPC 行为、气泡与一次性反应的数据表。
// 玩法侧要求「行为表做成数据，不写死在代码里」；动画名一律用 glb 里的原名。
// clip 为 null 表示纯程序动画（模型缺的动作先用程序顶上，留好替换接口）。
//
// 字段：
//   clip     glb 内动画名；null = 程序动画
//   weight   抽取权重（0 = 只靠 trigger 触发，不参与随机抽取）
//   dur      持续秒数区间 [min,max]
//   big      是否「大动作」（带位移 / jump / run / sit 起身）；全局同一时刻只允许一个
//   move     位移脚本：shift | stock | dash | cones | backToDesk | toBoss
//   trigger  enter6 | heroJump | enter34 | shot | lapsEnd，由 AI 事件触发
//   cooldown 触发型行为的冷却秒数
//   facing   away = 背对出生点；desk = 面朝工位；door = 转头看灰框；boss = 看入口
//   bubble   行为自带气泡（图标 key 或短句 key）
//   proc     程序动画名（点头 / 摇头 / 拍桌 / 握拳 / 拉伸 / 掀布）
//
// §3.6 验收：60 秒内每人至少 3 种不同待机行为，且没有两人同时做同一个动作。
// 因此每套行为表里 weight>0 的条目至少 3 条、且 clip 尽量互不重复；
// 抽取时再由 npcAI.chooseBehavior() 排除「上一条」与「别人正在播的 clip」。

const A = (o) => Object.freeze(o);

export const BEHAVIORS = {
  neil: {
    // 开场就开放，只有一套；1-3 通关后切 boss 套
    open: [
      A({ id: 'dribble', clip: 'crossover_dribble', weight: 5, dur: [4, 6], big: false, ball: true, bubbles: ['B1'] }),
      A({ id: 'shot', clip: 'basketball_shot', weight: 1, dur: [1.8, 2.4], big: false, ball: true, bubbles: ['B2'], procAfter: 'ballReturn' }),
      A({ id: 'lookDoor', clip: 'idle', weight: 2, dur: [1.4, 1.8], big: false, facing: 'door', bubbles: ['B3'] }),
      A({ id: 'shift', clip: 'walk', weight: 1, dur: [1.6, 2.4], big: true, move: 'shift' }),
      // 深化轮：扩充待机行为库，让 60 秒里不总是「运球 / 看门 / 挪一步」三件套
      A({ id: 'lookAround', clip: 'idle', weight: 2, dur: [1.6, 2.2], big: false, proc: 'lookAround' }),
      A({ id: 'pace', clip: 'run', weight: 1, dur: [1.4, 2.0], big: true, move: 'shift' }),
    ],
    boss: [
      A({ id: 'dribble', clip: 'crossover_dribble', weight: 5, dur: [4, 6], big: false, ball: true, bubbles: ['B4'] }),
      A({ id: 'lookBoss', clip: 'idle', weight: 2, dur: [1.5, 2.0], big: false, facing: 'boss', bubbles: ['B4'] }),
      A({ id: 'shift', clip: 'walk', weight: 2, dur: [1.6, 2.4], big: true, move: 'shift' }),
      A({ id: 'lookAround', clip: 'idle', weight: 2, dur: [1.6, 2.2], big: false, proc: 'lookAround' }),
      A({ id: 'pace', clip: 'run', weight: 1, dur: [1.4, 2.0], big: true, move: 'shift' }),
    ],
  },
  zhang: {
    closed: [
      A({ id: 'game', clip: 'play_mobile_game', weight: 6, dur: [3.5, 6], big: false, sit: true, bubbles: ['Z1', 'Z2'], icon: 'game' }),
      A({ id: 'turn', clip: 'turn', weight: 1, dur: [1.2, 1.6], big: false }),
      A({ id: 'doze', clip: 'idle', weight: 2, dur: [2, 3], big: false, proc: 'nod', bubbles: ['Z2'] }),
      A({ id: 'straighten', clip: 'wait', weight: 2, dur: [2, 3], big: false, proc: 'stretch' }),
      A({ id: 'armsUp', clip: 'standing_relax', weight: 2, dur: [2, 3], big: false, proc: 'stretch' }),
      A({ id: 'sitStill', clip: 'sit', weight: 2, dur: [2.4, 3.6], big: false, proc: 'nod' }),
    ],
    open: [
      A({ id: 'stock', clip: 'turn', weight: 4, dur: [1.8, 2.6], big: true, move: 'stock', bubbles: ['Z4'] }),
      A({ id: 'fold', clip: 'fold_arms', weight: 3, dur: [2.5, 4], big: false, bubbles: ['Z3', 'Z5'] }),
      A({ id: 'game', clip: 'play_mobile_game', weight: 2, dur: [3, 5], big: false, interruptOnNear: true, bubbles: ['Z5'] }),
      A({ id: 'rest', clip: 'idle', weight: 2, dur: [1.8, 2.6], big: false, proc: 'shake' }),
      A({ id: 'armsUp', clip: 'standing_relax', weight: 2, dur: [2, 3], big: false, proc: 'stretch' }),
      A({ id: 'pace', clip: 'walk', weight: 1, dur: [1.8, 2.6], big: true, move: 'stock' }),
      A({ id: 'greet', clip: 'standing_relax', weight: 0, dur: [1.6, 1.6], trigger: 'enter6', cooldown: 15, icon: 'dollar' }),
    ],
  },
  zwhy: {
    closed: [
      A({ id: 'wait', clip: 'wait', weight: 4, dur: [2.5, 4.5], big: false, facing: 'away', bubbles: ['W1', 'W2'] }),
      A({ id: 'jump', clip: 'jump', weight: 2, dur: [1.1, 1.6], big: true }),
      A({ id: 'rest', clip: 'sit', weight: 2, dur: [2.2, 3.4], big: false, bubbles: ['W2'] }),
      A({ id: 'shakeOff', clip: 'idle', weight: 2, dur: [1.8, 2.6], big: false, proc: 'shake' }),
      A({ id: 'pace', clip: 'walk', weight: 2, dur: [1.8, 2.6], big: true, move: 'shift' }),
      // U1-02 §2.3：玩家进 3.4m 先转身背对 1 秒，按 E 才转回来
      A({ id: 'ignore', clip: 'wait', weight: 0, dur: [1.0, 1.0], trigger: 'enter34', cooldown: 6, facing: 'away', icon: 'bang' }),
    ],
    open: [
      A({ id: 'dash', clip: 'run', weight: 3, dur: [2.4, 3.4], big: true, move: 'dash', bubbles: ['W3', 'W4'] }),
      A({ id: 'jump', clip: 'jump', weight: 2, dur: [1.1, 1.6], big: true }),
      A({ id: 'lineUp', clip: 'wait', weight: 3, dur: [2, 3.2], big: false, bubbles: ['W3'] }),
      A({ id: 'stretch', clip: 'idle', weight: 2, dur: [2, 3], big: false, proc: 'stretch' }),
      A({ id: 'pace', clip: 'walk', weight: 2, dur: [1.8, 2.6], big: true, move: 'shift' }),
      A({ id: 'mirrorJump', clip: 'jump', weight: 0, dur: [1.0, 1.0], trigger: 'heroJump', cooldown: 3, big: false, bubbles: ['W5'] }),
    ],
  },
  kezi: {
    closed: [
      A({ id: 'laps', clip: 'walk', weight: 4, dur: [5, 8], big: true, move: 'cones', speed: 1.6, facing: 'laps', bubbles: ['K2'] }),
      A({ id: 'files', clip: 'wait', weight: 3, dur: [2.5, 4], big: false, facing: 'desk', bubbles: ['K1'] }),
      A({ id: 'check', clip: 'idle', weight: 2, dur: [2, 3], big: false, proc: 'nod', bubbles: ['K1'] }),
      A({ id: 'salute', clip: 'wait', weight: 2, dur: [1.8, 2.6], big: false, proc: 'nod' }),
      A({ id: 'stampPaper', clip: 'idle', weight: 2, dur: [1.8, 2.6], big: false, proc: 'slapTable' }),
      A({ id: 'official', clip: 'wait', weight: 0, dur: [1.2, 1.2], trigger: 'enter34', cooldown: 8, icon: 'dots' }),
    ],
    open: [
      A({ id: 'laps', clip: 'walk', weight: 3, dur: [5, 8], big: true, move: 'cones', speed: 1.6, bubbles: ['K5'] }),
      A({ id: 'files', clip: 'wait', weight: 2, dur: [2.5, 4], big: false, facing: 'desk', bubbles: ['K3', 'K4'] }),
      A({ id: 'check', clip: 'idle', weight: 3, dur: [2, 3], big: false, proc: 'nod', bubbles: ['K3'] }),
      A({ id: 'salute', clip: 'wait', weight: 2, dur: [1.8, 2.6], big: false, proc: 'nod' }),
      A({ id: 'stampPaper', clip: 'idle', weight: 2, dur: [1.8, 2.6], big: false, proc: 'slapTable' }),
      A({ id: 'greet', clip: 'wait', weight: 0, dur: [1.4, 1.4], trigger: 'enter6', cooldown: 15, move: 'backToDesk', icon: 'bang' }),
    ],
  },
};

// §1 自言自语短句（编号接台词稿），未开放 / 开放后两套由 AI 按 open 状态挑选。
export const BUBBLE_LINES = {
  B1: '……', B2: '又没进。', B3: '门不会自己回来的。', B4: '尽头那东西还在等。',
  Z1: '这把再输就收摊。', Z2: '没料没生意啊……',
  Z3: '货真价实，童叟无欺！', Z4: '合一把是一把！', Z5: '欠的那点，不急，不急。',
  W1: '啧。', W2: '这手速也敢来？', W3: '纪录还是我的。', W4: '来不来？', W5: '跳得挺高嘛。',
  K1: '还没到办理时间。', K2: '……今天才走了八千步。',
  K3: '材料带齐了吗？', K4: '锁着的先登记，别硬撬。', K5: '巡查完毕，一切正常。',
  // 深化轮：玩家久留反应短句（编号接台词稿，一次性、带冷却）
  L1: '……还站着？', L2: '看够了没，随便看。', L3: '盯着我干嘛。', L4: '要办什么，说。',
};
// 表情气泡（无字）；与短句共用一个气泡框，图形由程序画。
export const BUBBLE_ICONS = {
  dots: '…', bang: '！', dollar: '$', game: '▣',
};
export const DEFAULT_ICON = {
  neil: 'dots', zhang: 'game', zhangOpen: 'dollar',
  zwhy: 'bang', kezi: 'dots', keziOpen: 'bang',
};

// §2.4 一次性反应（回房时播，只播一次）。proc = 程序动画，clip = glb 动画。
export const REACTIONS = {
  stage: {
    '1-1': [{ id: 'zhang', proc: 'standUp', dur: 1.6, icon: 'dollar', move: 'toCounter' }],
    '1-2': [{ id: 'zwhy', clip: 'jump', dur: 1.2, proc: 'turnFront' }],
    '1-3': [
      { id: 'kezi', clip: 'wait', dur: 1.4, proc: 'backToDesk', icon: 'bang' },
      { id: 'neil', clip: 'walk', dur: 2.2, move: 'toBoss' },
    ],
    // 1-B：全员转向灰框里亮起的新门，各冒一次「！」（由 npcAI 错峰显示）
    '1-B': [{ id: '*', clip: 'idle', dur: 1.6, proc: 'lookAtDoor', facing: 'door', icon: 'bang' }],
  },
  tint: {
    niel: { id: 'neil', proc: 'nod', dur: 1.0 },
    zhang: { id: 'zhang', proc: 'slapTable', dur: 1.0 },
    zwhy: { id: 'zwhy', proc: 'fist', dur: 1.0 },
    kezi: { id: 'kezi', proc: 'stretch', dur: 1.0 },
  },
  // 深化轮：玩家在同一个 NPC 的 6m 内久留时的一次性反应。
  // 刻意不 breakAct —— 只叠加转头 / 程序姿态 / 一句气泡，不打断当前 act，
  // 因此不会干扰 §3.6「60 秒每人 ≥3 种待机行为」的抽样统计。
  linger: {
    neil:  { proc: 'lookAround', dur: 1.4, bubble: 'L1' },
    zhang: { proc: 'stretch',    dur: 1.4, bubble: 'L2' },
    zwhy:  { proc: 'shake',      dur: 1.2, bubble: 'L3' },
    kezi:  { proc: 'nod',        dur: 1.2, bubble: 'L4' },
  },
};

// 调度常量（§2.1 / §2.2 / §2.5 / §1）+ 深化轮新增的表现参数
export const AI = {
  actGap: [4, 8],       // 同一 NPC 两次 act 间隔
  bigOnlyOne: true,     // 同一时刻最多一个大动作
  walkSpeed: 1.2,       // 位移速度 m/s
  crossFade: 0.32,      // 打断 / 进 talk 的交叉淡入（深化轮 0.2→0.32，过渡更柔和）
  turnTime: 0.4,        // engage 整个人转向玩家
  watchLeave: 2.0,      // 离开 6m 后 2 秒退回 ambient
  bubbleMs: 2000,       // 气泡显示 2 秒
  bubbleCd: 20,         // 每人至少间隔 20 秒
  iconOverText: true,   // 图标优先级高于自言自语
  headMax: 60,          // 头最多转 60 度，超出部分转上身
  breathAmp: 0.01,      // 呼吸：上身缩放约 1%
  breathPeriod: [3, 4],

  // ── 深化轮：更自然的过渡 / 互看 / 避让 / 久留 ──
  breakGrace: 0.55,     // act 剩余不足 0.55s 时改用正常收尾，不硬切（避免抽搐）
  lookEase: 4.0,        // 转头插值速度（1/s），watch 离开时头不再瞬间弹回
  socialRadius: [2.5, 9], // 互看生效的 NPC 间距区间
  socialRate: 0.9,      // 每秒尝试让附近 NPC 互看的频率
  avoidRadius: 0.95,    // 位移时的局部排斥半径（不做寻路，只沿切向推开）
  lingerTime: 18,       // 玩家在 6m 内累计停留多久触发久留反应
  lingerCd: 26,         // 久留反应冷却
};

// 从一套行为里按权重抽一条（weight=0 的触发型不参与）
export function pickBehavior(list, rand = Math.random) {
  const pool = list.filter((b) => b.weight > 0);
  const total = pool.reduce((n, b) => n + b.weight, 0);
  let x = rand() * total;
  for (const b of pool) { x -= b.weight; if (x <= 0) return b; }
  return pool[pool.length - 1] || null;
}
export function triggerBehavior(list, name) {
  return list.find((b) => b.trigger === name) || null;
}
