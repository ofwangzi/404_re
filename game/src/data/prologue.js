// 序章 P-02 ~ P-04 文本数据（执行版 V1.1）。策划改台词只改这里。
// who: 'human' = 残留 AI 短暂露出的真人声线；'ai' = 稳定电子合成音；'player' = 404（玩家）
// 全部是自动气泡：玩家不需要回应、没有选项（用户决定：玩家不与 AI 互动）。ms = 显示时长（不填按字数估）。
// 剧本 P-02 的其余台词与三选一、P-03 拼装台词本版不做（执行版 §3、§4）。
const AI = '残留维护程序', ME = '404';
const ai = (text, o = {}) => ({ who: 'ai', name: AI, text, ...o });
const me = (text, o = {}) => ({ who: 'player', name: ME, text, ...o });

// P-02：AI 出现时唯一的一句（用户 11/3 定：保留；?ai_line=0 可关）
export const AI_LINE = { who: 'human', name: '', text: '……有人？', ms: 2600 };

// P-03：跳跃吐槽（按剧本恢复，执行版 V1.1 §4：累计 3 / 5 / 6 次起，各一次）
export const P03 = {
  jump3: ai('腿部功能正常。', { ms: 1800 }),
  jump5: ai('测试已经结束。', { ms: 1800 }),
  jump6: ai('……你很喜欢跳吗？', { ms: 2400 }),
};

// P-04：门前对白（剧本原文，玩家走到离门约 4m 时自动播放，无选项；播完才出现 [E] 推门）
export const P04 = {
  door: [
    ai('前面就是入口。'),
    me('进去会怎样？'),
    ai('你会获得一个方向。'),
    me('那不进去呢？'),
    ai('你会一直在这里。', { pre: 1000 }),
    me('那还是进去吧。'),
  ],
};

// 带路时的可选字幕（是否要说话待策划对剧本后定，默认空 = 安静带路）。
// 格式同上，可加 at: 'door_open' | 'wait'（玩家落后时）| 'arrive'（AI 到门边）
export const GUIDE_LINES = [];

// 待用户定：HISTORICAL SUCCESSFUL VISITS 不在初始房间做（执行版 §4），?visits=1 可预览，以后可能挪到 P-05
export const VISITS_TEXT = 'HISTORICAL SUCCESSFUL VISITS\n0 → 1';
