// Data-driven behavior selection; clip names are the original GLB names.
const action = (id, clip, weight, duration, big = false, move = false) => ({
  id,
  clip,
  weight,
  duration,
  big,
  move,
});
export const BEHAVIORS = {
  niel: {
    closed: [],
    open: [
      action("dribble", "crossover_dribble", 5, 5),
      action("shot", "basketball_shot", 1, 4, true),
      action("door", "idle", 2, 1.5),
      action("pace", "walk", 1, 3, true, true),
    ],
  },
  zhang: {
    closed: [
      action("phone", "play_mobile_game", 6, 5),
      action("turn", "turn", 1, 2),
      action("rest", "sit", 1, 3, true),
    ],
    open: [
      action("stock", "walk", 4, 2, true, true),
      action("arms", "fold_arms", 3, 4),
      action("phone", "play_mobile_game", 2, 4),
    ],
  },
  zwhy: {
    closed: [
      action("warmup", "wait", 4, 3),
      action("jump", "jump", 2, 2, true),
      action("turn", "idle", 1, 2),
    ],
    open: [
      action("sprint", "run", 3, 4, true, true),
      action("jump", "jump", 2, 2, true),
      action("warmup", "wait", 1, 3),
    ],
  },
  kezi: {
    closed: [
      action("lap", "walk", 4, 5.2, true, true),
      action("files", "wait", 3, 3),
      action("stretch", "idle", 1, 2),
    ],
    open: [
      action("lap", "walk", 3, 5.2, true, true),
      action("files", "wait", 2, 3),
      action("stretch", "idle", 1, 2),
    ],
  },
};
export function chooseBehavior(
  id,
  open,
  history = [],
  random = Math.random,
  boss = false,
) {
  let table = BEHAVIORS[id][open ? "open" : "closed"];
  if (id === "niel" && boss)
    table = table.filter((a) => a.id === "dribble" || a.id === "door");
  // Rotate through the repertoire before repeating; weights still decide order.
  let pool = table.filter(
    (a) => !history.slice(-Math.min(2, table.length - 1)).includes(a.id),
  );
  if (!pool.length) pool = table;
  let roll = random() * pool.reduce((n, a) => n + a.weight, 0);
  return pool.find((a) => (roll -= a.weight) < 0) || pool.at(-1);
}
export function desiredState({ talk, distance, acting, watchUntil, time }) {
  if (talk) return "talk";
  if (distance <= 3.4) return "engage";
  if (distance <= 6 || time < watchUntil) return "watch";
  return acting ? "act" : "ambient";
}
export const CHAT = {
  niel: { closed: ["……"], open: ["……", "门不会自己回来的。"] },
  zhang: {
    closed: ["这把再输就收摊。", "没料没生意啊……"],
    open: ["货真价实，童叟无欺！", "合一把是一把！", "欠的那点，不急，不急。"],
  },
  zwhy: {
    closed: ["啧。", "这手速也敢来？"],
    open: ["纪录还是我的。", "来不来？"],
  },
  kezi: {
    closed: ["还没到办理时间。", "……今天才走了八千步。"],
    open: ["材料带齐了吗？", "锁着的先登记，别硬撬。", "巡查完毕，一切正常。"],
  },
};
