// U1-02 §2.1 行为状态机 / §2.2 全局调度 / §2.5 气泡 / §2.4 一次性反应。
// 优先级：talk > engage > watch > act > ambient，高优先级可以打断低优先级。
// 只用各 glb 自带动画 + 程序转身 / 转头 / 位移，不做寻路。
import * as THREE from 'three';
import {
  BEHAVIORS, BUBBLE_LINES, BUBBLE_ICONS, DEFAULT_ICON, REACTIONS, AI,
  pickBehavior, triggerBehavior,
} from './behaviors.js';
import {
  SPOTS, STOOL, ZHANG_OPEN, NEIL_BOSS, PROPS, ACTIVITY, STAGES,
  WATCH_R, INTERACT_R, SPAWN,
} from './layout.js';
import { faceYaw } from './actors.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const dist = (x, z, p) => Math.hypot(x - p.x, z - p.z);

export function createNpcAI({ npcs, room, ui, getHero, options = {} }) {
  const ids = ['neil', 'zhang', 'zwhy', 'kezi'];
  let enabled = options.enabled !== false;
  let stage = options.stage || null;
  let variant = options.variant || 'A';
  let open = new Set(options.open || ['neil']);
  let tint = new Set(options.tint || []);
  let now = 0;
  let talkId = null;
  let bigOwner = null;
  let bubbleUntil = -1;
  let bubbleOwner = null;
  let lingerFired = 0;       // 深化轮：久留反应触发次数（CDP 验收可读）
  const reactionsDone = new Set();

  const S = {};
  for (const id of ids) {
    S[id] = {
      mode: 'ambient', gap: rnd(0.5, 6), // 随机起始时间点，避免四人同步（§2.1）
      act: null, actLeft: 0, proc: null, procT: 0, procDur: 0,
      movePath: null, moveIdx: 0, moveSpeed: AI.walkSpeed,
      bubbleNext: 0, was6: false, was34: false, lastHeroYaw: 0, watchUntil: 0, freeMove: false,
      breathPh: rnd(0, 6), breathPeriod: rnd(...AI.breathPeriod),
      bodyYaw: npcs.getYaw(id), reaction: null, reactionLeft: 0, lastActId: null,
      // 深化轮：转头平滑 / NPC 互看 / 玩家久留反应
      lookYaw: 0, socialLook: null,
      linger: 0, lingerNext: 0, lingerFocus: 0,
      lingerProc: null, lingerProcT: 0, lingerProcDur: 1.2,
    };
  }

  const ctx = () => ({ stage, variant, open, tint });
  const anchorForId = (id) => {
    const c = ctx();
    if (id === 'zhang' && c.open.has('zhang')) return { ...ZHANG_OPEN };
    if (id === 'neil' && (c.stage === '1-3' || c.stage === '1-B')) return { ...NEIL_BOSS[c.variant] };
    return id === 'zhang' ? { ...STOOL } : { ...SPOTS[id] };
  };
  const activityFor = (id) => {
    if (id === 'neil' && (stage === '1-3' || stage === '1-B')) {
      const a = NEIL_BOSS[variant]; return { type: 'circle', x: a.x, z: a.z, r: 0.7 };
    }
    if (id === 'zhang') return open.has('zhang') ? ACTIVITY.zhangOpen : ACTIVITY.zhang;
    return ACTIVITY[id];
  };
  const clampToActivity = (id, x, z) => {
    const a = activityFor(id);
    if (a.type === 'point') return { x: a.x, z: a.z };
    if (a.type === 'box') return {
      x: THREE.MathUtils.clamp(x, a.x - a.dx, a.x + a.dx),
      z: THREE.MathUtils.clamp(z, a.z - a.dz, a.z + a.dz),
    };
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
    return d > a.r ? { x: a.x + dx / d * a.r, z: a.z + dz / d * a.r } : { x, z };
  };
  const behaviorsFor = (id) => {
    if (id === 'neil') return (stage === '1-3' || stage === '1-B') ? BEHAVIORS.neil.boss : BEHAVIORS.neil.open;
    return open.has(id) ? BEHAVIORS[id].open : BEHAVIORS[id].closed;
  };
  // §3.6：60 秒内每人至少 3 种不同待机行为，且没有两人同时做同一个动作。
  // 「不同 clip」是硬约束，任何层级都不能放宽——深化轮扩充行为库后曾出现
  // zwhy 的 wait 与 kezi 的 files（也是 clip:wait）同帧播放，就是旧的放宽层
  // 把 busyClips 检查一起丢掉造成的。现在只在「不重复上一条 act」这一层放宽；
  // 若连不冲突的候选都没有，就跳过本次抽取、稍后重试，绝不硬塞一个撞 clip 的动作。
  function chooseBehavior(id, s) {
    const list = behaviorsFor(id).filter((b) => b.weight > 0);
    const busyClips = new Set();
    for (const o of ids) {
      if (o === id) continue;
      const so = S[o];
      if (so.act) busyClips.add(so.act.clip || 'idle');
      // crossFade / 一次性反应期间 current 可能短暂停留在别的 clip，一并计入
      const cur = npcs.byId[o]?.current;
      if (cur && cur !== 'idle' && (so.act || so.reaction)) busyClips.add(cur);
    }
    const bigTaken = !!(bigOwner && bigOwner !== id);
    const allowed = list.filter((b) => !busyClips.has(b.clip || 'idle') && !(bigTaken && b.big));
    const tiers = [
      allowed.filter((b) => b.id !== s.lastActId),
      allowed,
    ];
    const pool = tiers.find((p) => p.length);
    return pool ? pickBehavior(pool) : null;
  }

  // ── 动画 / 气泡 ───────────────────────────────────────────────────────
  function toIdle(id, fade = AI.crossFade) {
    npcs.toIdle(id, fade);
    // 篮球只归尼尔：别人回 idle 不能把尼尔手里的球收走
    if (id === 'neil') room.setBallMode('ground');
  }
  function emitBubble(id, key, icon = false) {
    if (!enabled || talkId !== null) return false;
    const p = npcs.getAnchor(id), hero = getHero();
    if (!p || dist(hero.x, hero.z, p) > WATCH_R) return false;
    if (now < bubbleUntil || now < S[id].bubbleNext) return false;
    const text = icon ? (BUBBLE_ICONS[key] || key) : (BUBBLE_LINES[key] || key);
    if (!text) return false;
    // 图标用 贴图分层/ui_bubble/ 的现成 PNG，短句由 UI 渲染文字（贴图说明 §4）
    ui.bubble(icon ? key : text, () => new THREE.Vector3(p.x, 3.35, p.z), { icon, iconKey: key });
    bubbleUntil = now + AI.bubbleMs / 1000;
    bubbleOwner = id;
    S[id].bubbleNext = now + AI.bubbleCd;
    return true;
  }
  function hideBubble() {
    ui.hideBubble?.();
    bubbleUntil = -1; bubbleOwner = null;
  }

  // ── 位移脚本（§3.2 活动圈内，不做寻路）──────────────────────────────
  function makePath(kind, id) {
    const a = npcs.getAnchor(id) || anchorForId(id);
    const c = ctx();
    switch (kind) {
      case 'shift': {
        const dx = (Math.random() < 0.5 ? -1 : 1) * rnd(1.0, 1.5);
        return [{ x: a.x + dx, z: a.z }, { x: a.x, z: a.z }];
      }
      case 'stock': {
        const dx = (Math.random() < 0.5 ? -1 : 1) * rnd(0.5, 1.0);
        return [{ x: ZHANG_OPEN.x + dx, z: ZHANG_OPEN.z }, { x: ZHANG_OPEN.x, z: ZHANG_OPEN.z }];
      }
      case 'dash': {
        const rec = PROPS.record;
        return [{ x: a.x - 1.15, z: a.z + 0.25 }, { x: rec.x + 1.0, z: rec.z + 0.4 }, { x: a.x, z: a.z }];
      }
      case 'cones': {
        const c0 = PROPS.cones, rad = c0.r + 0.46;
        const laps = 1 + Math.round(Math.random());
        const pts = [];
        const base = Math.atan2(a.z - c0.z, a.x - c0.x);
        for (let i = 1; i <= laps * 10; i++) {
          const ang = base + i / 10 * Math.PI * 2;
          pts.push({ x: c0.x + Math.cos(ang) * rad, z: c0.z + Math.sin(ang) * rad });
        }
        pts.push({ x: PROPS.desk.x - 1.15, z: PROPS.desk.z + 0.55 });
        return pts;
      }
      case 'backToDesk': return [{ x: PROPS.desk.x - 1.15, z: PROPS.desk.z + 0.55 }];
      case 'toBoss': return [{ ...NEIL_BOSS[c.variant] }];
      case 'toCounter': return [{ ...ZHANG_OPEN }];
      default: return null;
    }
  }
  function tickMove(id, s, dt) {
    if (!s.movePath) return false;
    const p = npcs.getAnchor(id);
    const target = s.movePath[s.moveIdx];
    if (!target) { s.movePath = null; return false; }
    const dx = target.x - p.x, dz = target.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.08) {
      s.moveIdx++;
      if (s.moveIdx >= s.movePath.length) { s.movePath = null; return false; }
      return true;
    }
    const step = Math.min(d, s.moveSpeed * dt);
    let nx = p.x + dx / d * step, nz = p.z + dz / d * step;
    // 深化轮：局部排斥，避免两个 NPC 走成一团。不做寻路，只沿两人连线把步进推开一点；
    // 推开后仍会被 clampToActivity 钳回各自活动圈，不会越界。
    for (const o of ids) {
      if (o === id) continue;
      const oq = npcs.getAnchor(o);
      if (!oq) continue;
      const ox = nx - oq.x, oz = nz - oq.z, od = Math.hypot(ox, oz);
      if (od > 1e-4 && od < AI.avoidRadius) {
        const push = (AI.avoidRadius - od) * 0.55;
        nx += ox / od * push; nz += oz / od * push;
      }
    }
    // 一次性回房反应（toCounter / toBoss / backToDesk）要跨出平时活动圈，免钳制
    const q = s.freeMove ? { x: nx, z: nz } : clampToActivity(id, nx, nz);
    npcs.setAnchor(id, q.x, q.z);
    // 走路时身体朝运动方向
    s.bodyYaw = norm(Math.atan2(dx, dz) - s.bodyYaw) * Math.min(1, dt * 8) + s.bodyYaw;
    return true;
  }

  // ── act 生命周期 ─────────────────────────────────────────────────────
  function breakAct(id, s) {
    if (s.act) {
      if (bigOwner === id) bigOwner = null;
      s.act = null; s.actLeft = 0; s.movePath = null; s.moveIdx = 0;
      s.proc = null; s.pendingBubble = null; // 被打断的 act 不续做，也不再冒它的气泡
      toIdle(id, AI.crossFade);
      s.gap = rnd(...AI.actGap);
    }
  }
  function startAct(id, s, behavior) {
    if (!behavior) return;
    if (behavior.big && AI.bigOnlyOne && bigOwner && bigOwner !== id) { s.gap = 0.6; return; }
    s.act = behavior;
    s.lastActId = behavior.id; // §3.6 不连续重复同一个待机行为
    s.actLeft = rnd(...(behavior.dur || [2, 3]));
    s.mode = 'act';
    if (behavior.big) bigOwner = id;
    const clip = behavior.clip || 'idle';
    npcs.playClip(id, clip, { fade: AI.crossFade, speed: behavior.speed ? behavior.speed / AI.walkSpeed : 1 });
    s.movePath = behavior.move ? makePath(behavior.move, id) : null;
    s.moveIdx = 0;
    s.moveSpeed = behavior.move === 'cones' ? (behavior.speed || 1.6) : AI.walkSpeed * (behavior.clip === 'run' ? 2.2 : 1);
    s.proc = behavior.proc || null; s.procT = 0; s.procDur = behavior.proc ? s.actLeft : 0;
    if (behavior.ball) room.setBallMode(behavior.id === 'shot' ? 'shot' : 'dribble');
    if (behavior.icon) emitBubble(id, behavior.icon, true);
    else if (behavior.bubbles?.length) {
      // 延后一点再冒，避免动作刚起就叠满
      s.pendingBubble = behavior.bubbles[Math.floor(Math.random() * behavior.bubbles.length)];
    }
  }
  function finishAct(id, s) {
    const b = s.act;
    if (!b) return;
    if (bigOwner === id) bigOwner = null;
    if (b.ball) room.setBallMode('ground');
    if (b.procAfter === 'ballReturn') room.setBallMode('ground');
    s.act = null; s.actLeft = 0; s.movePath = null; s.moveIdx = 0;
    s.proc = null; s.pendingBubble = null;
    toIdle(id, AI.crossFade);
    s.gap = rnd(...AI.actGap);
    if (b.move === 'toCounter' || b.move === 'toBoss') s.gap = rnd(5, 8);
  }

  // ── 一次性反应（§2.4）───────────────────────────────────────────────
  function playReaction(id, spec, key) {
    if (!spec || reactionsDone.has(key)) return;
    reactionsDone.add(key);
    const s = S[id];
    breakAct(id, s);
    s.reaction = spec; s.reactionLeft = spec.dur || 1.0;
    s.proc = spec.proc || null; s.procT = 0; s.procDur = spec.dur || 1.0;
    s.movePath = spec.move ? makePath(spec.move, id) : null;
    s.moveIdx = 0; s.moveSpeed = AI.walkSpeed * 1.6;
    // 回房反应要走到新锚点（柜台后 / Boss 入口 / 工位前），不受平时活动圈钳制
    s.freeMove = !!spec.move;
    if (spec.clip) npcs.playClip(id, spec.clip, { fade: AI.crossFade });
    // 图标错峰：1-B 全员「！」不能同一秒抢同一个气泡框（§1 / §2.5 同时最多一个）
    if (spec.icon) setTimeout(() => emitBubble(id, spec.icon, true), 450 + (spec.delay || 0) * 1000);
    if (id === 'zhang' && spec.move === 'toCounter') room.liftCover?.();
    room.setOpen?.([...open]);
  }
  function onStage(st) {
    if (!STAGES[st]) return;
    stage = st;
    const cfg = STAGES[st];
    // ?stage= 直接切到「通关回房」状态：开放名单 / 上色角落 / 房间状态一起同步
    open = new Set(cfg.open);
    tint = new Set(cfg.tint);
    room.setOpen?.([...open]);
    const list = REACTIONS.stage[st] || [];
    for (const spec of list) {
      if (spec.id === '*') {
        // 1-B 全员「！」按 2 秒气泡时长错峰，保证每人都能轮到（§1 同时最多一个）
        ids.forEach((id, i) => playReaction(
          id, { ...spec, delay: i * (AI.bubbleMs / 1000 + 0.35) }, `stage:${st}:${id}`,
        ));
      } else {
        // 与 ?open= 触发的开张反应共用 key，避免两条路径把同一反应播两次
        const key = st === '1-1' ? 'open:zhang'
          : st === '1-2' ? 'open:zwhy'
            : (st === '1-3' && spec.id === 'kezi') ? 'open:kezi'
              : `stage:${st}:${spec.id}`;
        playReaction(spec.id, spec, key);
      }
    }
    // 锚点同步：老张站柜台后；正在播「走到柜台」反应时不瞬移，让位移脚本跑完
    if (!S.zhang.reaction?.move) npcs.setAnchor('zhang', ZHANG_OPEN.x, ZHANG_OPEN.z);
    // 1-3 后尼尔移到 Boss 入口；A 版让到侧边、B 版挡在入口前
    if ((st === '1-3' || st === '1-B') && !S.neil.reaction?.move) {
      const a = NEIL_BOSS[variant];
      npcs.setAnchor('neil', a.x, a.z);
    }
  }
  function onOpen(nextOpen, { reaction = true } = {}) {
    const prev = open;
    open = new Set(nextOpen);
    room.setOpen?.([...open]);
    if (!reaction) return;
    if (!prev.has('zhang') && open.has('zhang')) {
      const spec = REACTIONS.stage['1-1'][0];
      playReaction('zhang', spec, 'open:zhang');
    }
    if (!prev.has('zwhy') && open.has('zwhy')) {
      playReaction('zwhy', REACTIONS.stage['1-2'][0], 'open:zwhy');
    }
    if (!prev.has('kezi') && open.has('kezi')) {
      playReaction('kezi', REACTIONS.stage['1-3'][0], 'open:kezi');
    }
    // 锚点立刻切到新位置（老张站柜台后），未播反应时也要正确
    if (open.has('zhang') && !S.zhang.reaction) npcs.setAnchor('zhang', ZHANG_OPEN.x, ZHANG_OPEN.z);
  }
  function onTint(corners, { reaction = true } = {}) {
    const next = new Set(corners);
    if (reaction) {
      for (const k of next) {
        if (tint.has(k) || k === 'all') continue;
        const spec = REACTIONS.tint[k];
        if (spec) playReaction(spec.id, spec, `tint:${k}`);
      }
    }
    tint = next;
  }
  function onHeroJump() {
    if (!enabled || talkId || !open.has('zwhy')) return;
    const p = npcs.getAnchor('zwhy'), hero = getHero();
    if (!p || dist(hero.x, hero.z, p) > WATCH_R) return;
    const b = triggerBehavior(BEHAVIORS.zwhy.open, 'heroJump');
    if (!b || now < (S.zwhy.jumpCd || 0)) return;
    S.zwhy.jumpCd = now + (b.cooldown || 3);
    // 0.3 秒后跟着跳（§2.3）
    setTimeout(() => {
      if (!enabled || talkId) return;
      const s = S.zwhy;
      if (s.reaction) return;
      breakAct('zwhy', s);
      npcs.playClip('zwhy', 'jump', { fade: 0.1 });
      s.reaction = { dur: 0.9 }; s.reactionLeft = 0.9;
      emitBubble('zwhy', b.bubbles?.[0] || 'W5');
    }, 300);
  }
  function talkStart(id) {
    talkId = id; hideBubble();
    const s = S[id];
    breakAct(id, s);
    s.reaction = null; s.reactionLeft = 0;
    npcs.playClip(id, 'idle', { fade: AI.crossFade });
    s.mode = 'talk';
  }
  function talkEnd(id) {
    if (talkId === id) talkId = null;
    S[id].gap = rnd(1.5, 3);
  }
  function setEnabled(on) {
    enabled = !!on;
    if (!enabled) {
      hideBubble(); bigOwner = null;
      for (const id of ids) {
        const s = S[id];
        breakAct(id, s); s.reaction = null; s.reactionLeft = 0;
        s.lookYaw = 0; s.socialLook = null;
        s.linger = 0; s.lingerProc = null; s.lingerFocus = 0;
        s.mode = 'off'; npcs.toIdle(id, 0.1); npcs.pose(id, {});
        npcs.setAnchor(id, anchorForId(id).x, anchorForId(id).z);
        npcs.setYaw(id, faceYaw(anchorForId(id), 'blend'));
      }
    } else for (const id of ids) S[id].gap = rnd(0.5, 3);
  }

  // ── 每帧 ─────────────────────────────────────────────────────────────
  function update(dt) {
    now += dt;
    const hero = getHero();
    for (const id of ids) {
      const s = S[id], n = npcs.byId[id];
      const p = npcs.getAnchor(id) || anchorForId(id);
      const d = dist(hero.x, hero.z, p);
      if (!enabled) {
        npcs.mark(id, 'off', 'npcai=0');
        npcs.pose(id, {});
        continue;
      }

      // 优先级判定：玩家离开 6m 后再过 2 秒才退回 ambient（§2.1 / §3.1）
      let wantMode;
      if (talkId === id) wantMode = 'talk';
      else if (d <= INTERACT_R) wantMode = 'engage';
      else if (d <= WATCH_R) { wantMode = 'watch'; s.watchUntil = now + AI.watchLeave; }
      else if (now < s.watchUntil) wantMode = 'watch';
      else wantMode = (s.act || s.reaction) ? 'act' : 'ambient';
      const prevMode = s.mode;
      s.mode = wantMode;
      const in6 = d <= WATCH_R, in34 = d <= INTERACT_R;

      // ── 深化轮：转头平滑 / NPC 互看 / 久留姿态 ──────────────────────
      // 原来 watch→ambient 时 lookYaw 直接赋 0，头会瞬间弹回。这里维护一个实际角度
      // s.lookYaw，按 lookEase 插值到目标方向，talk/engage/act/ambient 全部共用。
      const heroWorld = Math.atan2(hero.x - p.x, hero.z - p.z);
      let desiredLook = (wantMode === 'watch' && talkId === null)
        ? norm(heroWorld - s.bodyYaw) : 0;
      const social = s.socialLook && now < s.socialLook.until ? s.socialLook : null;
      // 互看只在玩家不在场、且不是 talk/engage/reaction 这类高优先级状态时生效，
      // 不会抢「看玩家」这个 §2.1 的主行为。
      if (social && !in6 && wantMode !== 'talk' && wantMode !== 'engage' && !s.reaction) {
        const sq = npcs.getAnchor(social.target) || anchorForId(social.target);
        if (sq) {
          const sd = Math.hypot(p.x - sq.x, p.z - sq.z);
          if (sd >= AI.socialRadius[0] && sd <= AI.socialRadius[1]) {
            desiredLook = norm(Math.atan2(sq.x - p.x, sq.z - p.z) - s.bodyYaw);
          }
        }
      }
      if (now < s.lingerFocus) desiredLook = norm(heroWorld - s.bodyYaw);
      s.lookYaw = norm(s.lookYaw + norm(desiredLook - s.lookYaw) * Math.min(1, dt * AI.lookEase));

      if (s.lingerProc) {
        s.lingerProcT += dt;
        if (s.lingerProcT >= s.lingerProcDur) s.lingerProc = null;
      }
      // 久留反应的程序姿态叠加在当前 act 之上（不打断 act，§3.6 抽样不受影响）
      const lingerOn = !!s.lingerProc;
      const procOf = (fallback) => lingerOn ? s.lingerProc : fallback;
      const procTOf = (fallback) => lingerOn
        ? Math.min(1, s.lingerProcT / s.lingerProcDur) : fallback;

      // 进入 / 离开 6m、3.4m 的事件
      if (in6 && !s.was6) {
        const b = triggerBehavior(behaviorsFor(id), 'enter6');
        if (b && now >= (s.enter6Next || 0)) {
          s.enter6Next = now + (b.cooldown || 15);
          if (b.icon) emitBubble(id, b.icon, true);
          if (b.move) { s.movePath = makePath(b.move, id); s.moveIdx = 0; }
          if (b.clip) npcs.playClip(id, b.clip, { fade: AI.crossFade });
        }
      }
      if (in34 && !s.was34 && talkId === null) {
        const b = triggerBehavior(behaviorsFor(id), 'enter34');
        if (b && now >= (s.enter34Next || 0)) {
          s.enter34Next = now + (b.cooldown || 6);
          breakAct(id, s);
          s.reaction = { dur: b.dur?.[0] || 1.0, facing: b.facing };
          s.reactionLeft = s.reaction.dur;
          if (b.clip) npcs.playClip(id, b.clip, { fade: 0.1 });
          if (b.icon) emitBubble(id, b.icon, true);
        }
      }
      s.was6 = in6; s.was34 = in34;

      // ── 深化轮：玩家久留反应 ──────────────────────────────────────
      // 累计玩家在 6m 内的停留时间；离开后快速衰减，避免「路过攒时间」。
      // 触发时只加一句气泡 + 一段程序姿态 + 强制看向玩家，不 breakAct，
      // 所以 §3.6 的待机行为抽样完全不受影响。
      if (in6 && talkId === null) s.linger += dt;
      else s.linger = Math.max(0, s.linger - dt * 2);
      if (s.linger >= AI.lingerTime && now >= s.lingerNext) {
        s.linger = 0;
        s.lingerNext = now + AI.lingerCd;
        const spec = REACTIONS.linger[id];
        if (spec) {
          s.lingerFocus = now + spec.dur;
          s.lingerProc = spec.proc;
          s.lingerProcT = 0;
          s.lingerProcDur = spec.dur;
          lingerFired++;
          emitBubble(id, spec.bubble);
        }
      }

      // talk：0.2 秒内停下面向玩家，期间不位移、不冒气泡
      if (wantMode === 'talk') {
        const wantYaw = Math.atan2(hero.x - p.x, hero.z - p.z);
        s.bodyYaw += norm(wantYaw - s.bodyYaw) * Math.min(1, dt / AI.crossFade);
        npcs.setYaw(id, s.bodyYaw);
        npcs.mark(id, 'talk', '对话中');
        npcs.pose(id, { lookYaw: s.lookYaw, breath: 0 });
        continue;
      }

      // 一次性反应优先于普通 act
      if (s.reaction) {
        s.reactionLeft -= dt; s.procT += dt;
        if (s.movePath) tickMove(id, s, dt);
        const r = s.reaction;
        const turnTo = (yaw) => { s.bodyYaw += norm(yaw - s.bodyYaw) * Math.min(1, dt / AI.turnTime); };
        if (r.facing === 'away') turnTo(faceYaw(anchorForId(id)) + Math.PI);
        else if (r.facing === 'door' || r.facing === 'boss') turnTo(Math.atan2(SPOTS.door.x - p.x, SPOTS.door.z - p.z));
        else if (r.facing === 'front') turnTo(Math.atan2(SPAWN.x - p.x, SPAWN.z - p.z));
        else if (r.facing === 'backToDesk') turnTo(Math.atan2(PROPS.desk.x - p.x, PROPS.desk.z - p.z));
        npcs.setYaw(id, s.bodyYaw);
        npcs.mark(id, 'reaction', r.move ? `回房反应·${r.move}` : '回房反应');
        npcs.pose(id, {
          lookYaw: s.lookYaw,
          proc: procOf(s.proc), procT: procTOf(s.procDur ? Math.min(1, s.procT / s.procDur) : 0),
          breath: 0,
        });
        if (s.reactionLeft <= 0) {
          s.reaction = null; s.proc = null; s.movePath = null; s.freeMove = false;
          toIdle(id, AI.crossFade); s.gap = rnd(2, 4);
        }
        continue;
      }

      // engage：停下当前动作，0.4 秒整个人转向玩家，播 idle
      if (wantMode === 'engage') {
        // 深化轮：act 快结束时不再硬切。原来一进 3.4m 就无条件 breakAct，
        // 哪怕只剩 0.2 秒也照样 toIdle，看起来像抽搐；改成让它自然收尾。
        if (s.act) {
          if (s.actLeft <= AI.breakGrace) finishAct(id, s);
          else breakAct(id, s);
        }
        const wantYaw = Math.atan2(hero.x - p.x, hero.z - p.z);
        s.bodyYaw += norm(wantYaw - s.bodyYaw) * Math.min(1, dt / AI.turnTime);
        npcs.setYaw(id, s.bodyYaw);
        npcs.mark(id, 'engage', '等交互');
        npcs.pose(id, { breath: 0.006 * Math.sin(now * 2), lookYaw: s.lookYaw });
        if (now > bubbleUntil && bubbleOwner === id) bubbleOwner = null;
        continue;
      }

      // watch / act / ambient：当前动作照常做，只把头/上身转向玩家。
      // 深化轮：统一用插值后的 s.lookYaw（上面已按 watch / 互看 / 久留算出目标）。
      const lookYaw = s.lookYaw;

      if (!s.act && prevMode === 'engage' && s.gap > 1.5) s.gap = Math.min(s.gap, 1.2);
      if (!s.act) {
        s.gap -= dt;
        // §2.1：watch 只是「转头看玩家」，当前/后续 act 照常进行，不额外压掉抽取
        if (s.gap <= 0) {
        const b = chooseBehavior(id, s);
        if (b) startAct(id, s, b);
        else s.gap = 0.5; // 当前没有不冲突的 clip，稍后重试而不是硬塞
      }
      }
      if (s.act) {
        s.actLeft -= dt;
        s.procT += dt;
        const moving = s.movePath ? tickMove(id, s, dt) : false;
        if (s.pendingBubble && s.actLeft < (s.act.dur?.[1] || 2) * 0.6) {
          emitBubble(id, s.pendingBubble); s.pendingBubble = null;
        }
        // 摸鱼时玩家一走近就收手（§2.3 老张）
        if (s.act.interruptOnNear && in6) finishAct(id, s);
        else if (s.actLeft <= 0 || (!moving && s.movePath === null && s.act.move)) finishAct(id, s);
      } else {
        // 没在 act：播 idle，缓慢转回锚点朝向
        if (!n?.current || n.current !== 'idle') toIdle(id, 0.25);
        const base = faceYaw(anchorForId(id));
        const f = s.act?.facing;
        const target = f === 'away' ? base + Math.PI : base;
        s.bodyYaw += norm(target - s.bodyYaw) * Math.min(1, dt * 2.5);
      }
      if (!s.act && wantMode !== 'watch') {
        const base = faceYaw(anchorForId(id));
        s.bodyYaw += norm(base - s.bodyYaw) * Math.min(1, dt * 2.5);
      }

      // 面向类行为（看门框 / 看入口 / 看工位）
      if (s.act?.facing === 'door' || s.act?.facing === 'boss') {
        const t = SPOTS.door;
        const w = Math.atan2(t.x - p.x, t.z - p.z);
        npcs.pose(id, { lookYaw: norm(w - s.bodyYaw), proc: procOf(s.proc), procT: procTOf(s.procDur ? Math.min(1, s.procT / s.procDur) : 0), breath: 0 });
      } else if (s.act?.facing === 'desk') {
        const w = Math.atan2(PROPS.desk.x - p.x, PROPS.desk.z - p.z);
        s.bodyYaw += norm(w - s.bodyYaw) * Math.min(1, dt * 3);
        npcs.pose(id, { lookYaw: lookYaw, proc: procOf(s.proc), procT: procTOf(s.procDur ? Math.min(1, s.procT / s.procDur) : 0), breath: 0 });
      } else {
        const breath = AI.breathAmp * Math.sin(now / s.breathPeriod * Math.PI * 2);
        npcs.pose(id, { lookYaw, breath, proc: procOf(s.proc), procT: procTOf(s.procDur ? Math.min(1, s.procT / s.procDur) : 0) });
      }
      npcs.setYaw(id, s.bodyYaw);
      const label = s.act ? `${s.act.id} · ${npcs.byId[id]?.current || ''}` : (wantMode === 'watch' ? '看玩家' : '常驻');
      npcs.mark(id, wantMode, label);
    }

    // ── 深化轮：NPC 互看调度 ────────────────────────────────────────
    // 有人正在做「大动作」（跳 / 跑 / 投篮 / 绕锥桶）时，附近不在高优先级状态的
    // NPC 会转头看过去一小会儿。这里只设一个注意目标，状态优先级与 act 抽样都不动。
    if (enabled) {
      const big = bigOwner && S[bigOwner]?.act ? bigOwner : null;
      if (big && Math.random() < dt * AI.socialRate) {
        for (const id of ids) {
          if (id === big) continue;
          const s = S[id];
          if (s.mode === 'talk' || s.mode === 'engage' || s.reaction) continue;
          if (s.socialLook && now < s.socialLook.until) continue;
          const p = npcs.getAnchor(id), q = npcs.getAnchor(big);
          if (!p || !q) continue;
          const d = Math.hypot(p.x - q.x, p.z - q.z);
          if (d < AI.socialRadius[0] || d > AI.socialRadius[1]) continue;
          s.socialLook = { target: big, until: now + rnd(1.2, 2.4) };
        }
      }
    }
    // 气泡到点自动收起
    if (bubbleUntil > 0 && now >= bubbleUntil) hideBubble();
  }

  return {
    update, talkStart, talkEnd, onStage, onOpen, onTint, onHeroJump, setEnabled,
    get enabled() { return enabled; },
    get stage() { return stage; },
    setVariant(v) { variant = v; },
    activity(id) { return ids.includes(id) ? { ...activityFor(id) } : null; },
    states() {
      return Object.fromEntries(ids.map((id) => {
        const s = S[id], p = npcs.getAnchor(id) || {};
        return [id, {
          mode: enabled ? s.mode : 'off', clip: npcs.byId[id]?.current || null,
          act: s.act?.id || null, reaction: s.reaction ? 'playing' : null,
          gap: +Math.max(0, s.gap).toFixed(1),
          x: +(p.x ?? 0).toFixed(2), z: +(p.z ?? 0).toFixed(2),
          bubbleCd: +Math.max(0, s.bubbleNext - now).toFixed(1),
          // 深化轮：CDP 验收可直接核对转头平滑 / 互看 / 久留反应
          lookYaw: +s.lookYaw.toFixed(2),
          social: s.socialLook && now < s.socialLook.until ? s.socialLook.target : null,
          linger: +s.linger.toFixed(1),
          lingering: now < s.lingerFocus,
        }];
      }));
    },
    get debug() {
      return {
        now: +now.toFixed(1), bigOwner, bubbleOwner, talkId,
        reactionsDone: [...reactionsDone],
        lingerFired,
        socialCount: ids.filter((id) => S[id].socialLook && now < S[id].socialLook.until).length,
      };
    },
  };
}
