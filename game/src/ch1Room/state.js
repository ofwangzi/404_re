// U1-01 progression; query overrides are previews and never written to the save.
export const IDS = ["niel", "zhang", "zwhy", "kezi"];
export const STAGES = ["1-1", "1-2", "1-3", "1-B", "1-S1", "1-S2"];
export const OWNER = {
  "1-1": "niel",
  "1-2": "niel",
  "1-3": "niel",
  "1-B": "niel",
  "1-S1": "zwhy",
  "1-S2": "kezi",
};
export function normalizeState(raw = {}) {
  const cleared = STAGES.filter((id) => raw?.clearedStages?.includes(id));
  const has = (id) => cleared.includes(id),
    full = has("1-B");
  return {
    clearedStages: cleared,
    unlockedStages: STAGES.filter(
      (id) =>
        id === "1-1" ||
        {
          "1-2": has("1-1"),
          "1-3": has("1-2"),
          "1-B": has("1-3"),
          "1-S1": has("1-2"),
          "1-S2": has("1-3"),
        }[id],
    ),
    npcOpen: {
      niel: true,
      zhang: has("1-1"),
      zwhy: has("1-2"),
      kezi: has("1-3"),
    },
    tint: {
      niel: ["1-1", "1-2", "1-3"].filter(has).length,
      zhang: has("1-1"),
      zwhy: has("1-S1"),
      kezi: has("1-S2"),
      roomFull: full,
    },
    doorState: full ? "ch2" : "empty",
    neilVariant: raw?.neilVariant === "A" ? "A" : "B",
    returnNpcId: IDS.includes(raw?.returnNpcId) ? raw.returnNpcId : null,
    seen: Array.isArray(raw?.seen)
      ? raw.seen.filter((x) => typeof x === "string")
      : [],
    record: Number.isFinite(raw?.record) && raw.record > 0 ? raw.record : 90,
  };
}
export function completeStage(state, stage, seconds) {
  if (!state.unlockedStages.includes(stage)) return state;
  const next = normalizeState({
    ...state,
    clearedStages: [...new Set([...state.clearedStages, stage])],
    returnNpcId: OWNER[stage],
  });
  if (stage === "1-S1" && Number.isFinite(seconds) && seconds > 0)
    next.record = Math.min(state.record, seconds);
  return next;
}
export function previewState(raw, params) {
  let s = normalizeState(raw);
  const stage = params.get("stage"),
    index = STAGES.indexOf(stage);
  if (index >= 0 && index <= 3)
    s = normalizeState({ ...s, clearedStages: STAGES.slice(0, index + 1) });
  if (["A", "B"].includes(params.get("niel")))
    s.neilVariant = params.get("niel");
  for (const id of (params.get("open") || "").split(","))
    if (IDS.includes(id)) s.npcOpen[id] = true;
  for (const id of (params.get("tint") || "").split(",")) {
    if (IDS.includes(id)) s.tint[id] = id === "niel" ? 3 : true;
    if (id === "all") {
      s = normalizeState({
        ...s,
        clearedStages: [
          ...new Set([...s.clearedStages, ...STAGES.slice(0, 4)]),
        ],
      });
      IDS.forEach((k) => (s.tint[k] = k === "niel" ? 3 : true));
      s.tint.roomFull = true;
      s.doorState = "ch2";
    }
  }
  if (s.npcOpen.zwhy && !s.unlockedStages.includes("1-S1"))
    s.unlockedStages.push("1-S1");
  if (s.npcOpen.kezi && !s.unlockedStages.includes("1-S2"))
    s.unlockedStages.push("1-S2");
  return s;
}

export function pendingReactions(s) {
  const events = [];
  for (const id of IDS) {
    if (id !== "niel" && s.npcOpen[id])
      events.push({ id, type: "open", key: `reaction:${id}:open` });
    if (s.tint[id])
      events.push({ id, type: "tint", key: `reaction:${id}:tint` });
  }
  if (s.clearedStages.includes("1-3"))
    events.push({ id: "niel", type: "open", key: "reaction:niel:boss" });
  if (s.doorState === "ch2")
    for (const id of IDS)
      events.push({ id, type: "ending", key: `reaction:${id}:ending` });
  return events.filter((e) => !s.seen.includes(e.key));
}
