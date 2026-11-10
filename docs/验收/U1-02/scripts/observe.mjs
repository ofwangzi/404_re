// §3.6 60 秒连续观察（确定性步进版）
// 无头 Chrome 后台会暂停 / 降频 rAF，导致按墙钟采样的状态机冻结。
// 这里改用 window.__ch1.stepSim(1) 手动推进模拟时间，每个采样点都是确定的 1 秒 AI 时间。
// 所有 CDP 调用都带超时，避免脚本静默挂死。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CDP = process.env.CH1_CDP || 'http://127.0.0.1:9333';
const BASE = process.env.CH1_BASE || 'http://127.0.0.1:5173/';
const OUT = process.env.CH1_OUT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[observe3]', ...a);

function session(url) {
  const ws = new WebSocket(url);
  const pending = new Map(); let seq = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.rej(new Error(m.error.message)) : p.res(m.result);
    }
  };
  const ready = new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  return {
    ready, ws,
    send(method, params = {}, timeoutMs = 12000) {
      const id = ++seq;
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error(`${method} 超时 ${timeoutMs}ms`));
        }, timeoutMs);
        pending.set(id, {
          res: (v) => { clearTimeout(timer); res(v); },
          rej: (e) => { clearTimeout(timer); rej(e); },
        });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    close() { ws.close(); },
  };
}
const ev = async (s, expression) => {
  const r = await s.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
  return r.result.value;
};

let browser, s, targetId;
try {
  const ver = await (await fetch(`${CDP}/json/version`)).json();
  browser = session(ver.webSocketDebuggerUrl); await browser.ready;
  log('browser ws 已连接');
  ({ targetId } = await browser.send('Target.createTarget', { url: 'about:blank' }));
  const list = await (await fetch(`${CDP}/json/list`)).json();
  const target = list.find((t) => t.id === targetId);
  if (!target) throw new Error('找不到新建的 target');
  s = session(target.webSocketDebuggerUrl); await s.ready;
  log('page ws 已连接', targetId);
  await s.send('Page.enable'); await s.send('Runtime.enable');
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  try { await s.send('Page.bringToFront'); } catch (e) { log('bringToFront 不支持，忽略:', e.message); }
  await s.send('Page.navigate', { url: BASE + '?ch1room=1' });
  log('已导航');

  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { if (await ev(s, 'typeof window.__ch1 !== "undefined" && typeof window.__ch1.stepSim === "function"')) { ready = true; break; } } catch {}
    await sleep(200);
  }
  if (!ready) throw new Error('window.__ch1.stepSim 未就绪（页面加载超时）');
  log('window.__ch1.stepSim 就绪');

  // 不 await Promise（可能永挂）；只轮询贴图加载计数
  let tex = null;
  for (let i = 0; i < 80; i++) {
    tex = await ev(s, 'window.__ch1.textures()');
    if (tex && (tex.ok > 0 || tex.failed?.length)) break;
    await sleep(200);
  }
  log('贴图状态', JSON.stringify(tex));
  await sleep(500);

  const ids = ['neil', 'zhang', 'zwhy', 'kezi'];
  const activities = await ev(s, `Object.fromEntries(${JSON.stringify(ids)}.map(id => [id, window.__ch1.activity(id)]))`);
  log('活动圈已取，开始 60 秒确定性采样');

  const samples = [];
  for (let i = 0; i < 60; i++) {
    const snap = await ev(s, `(() => {
      const c = window.__ch1;
      const step = c.stepSim(1, 0.05);
      return {
        t: step.aiNow,
        states: step.states,
        debug: step.debug,
        aiNow: step.aiNow,
        bubbles: document.querySelectorAll('.ch1-bubble:not(.ch1-hidden)').length,
      };
    })()`);
    samples.push(snap);
    if ((i + 1) % 10 === 0) log(`${i + 1}/60 秒（模拟时间 aiNow=${snap.aiNow}）`);
  }

  function inside(a, p) {
    if (!a) return true;
    if (a.type === 'point') return Math.hypot(p.x - a.x, p.z - a.z) < 0.08;
    if (a.type === 'box') return Math.abs(p.x - a.x) <= a.dx + 0.08 && Math.abs(p.z - a.z) <= a.dz + 0.08;
    return Math.hypot(p.x - a.x, p.z - a.z) <= a.r + 0.08;
  }
  const stat = {};
  for (const id of ids) {
    const clips = new Set(), acts = new Set(), modes = new Set();
    let outOfBounds = 0, moved = 0; let prev = null;
    for (const snap of samples) {
      const st = snap.states[id];
      if (st.clip) clips.add(st.clip);
      if (st.act) acts.add(st.act);
      modes.add(st.mode);
      if (!inside(activities[id], st)) outOfBounds++;
      if (prev && (Math.abs(st.x - prev.x) > 0.05 || Math.abs(st.z - prev.z) > 0.05)) moved++;
      prev = st;
    }
    stat[id] = {
      clips: [...clips], acts: [...acts], modes: [...modes],
      distinctActs: acts.size, outOfBounds, movedSamples: moved,
      activity: activities[id],
    };
  }
  const bigOwners = samples.map((x) => x.debug.bigOwner).filter(Boolean);
  // §3.6「没有两个人同时做同一个动作」：只比较正在执行 act 的 NPC 的 clip，
  // ambient 共用的 idle 不算「同一个动作」。
  const collisions = [];
  for (const x of samples) {
    const active = ids
      .map((id) => ({ id, clip: x.states[id].clip, act: x.states[id].act }))
      .filter((v) => v.act && v.act !== '-' && v.clip && v.clip !== 'null');
    const byClip = new Map();
    for (const v of active) {
      if (!byClip.has(v.clip)) byClip.set(v.clip, []);
      byClip.get(v.clip).push(v.id);
    }
    for (const [clip, group] of byClip) if (group.length > 1) collisions.push({ t: x.t, clip, ids: group });
  }
  const report = {
    pass36: ids.every((id) => stat[id].distinctActs >= 3)
      && ids.every((id) => stat[id].outOfBounds === 0)
      && collisions.length === 0
      && samples.every((x) => x.bubbles <= 1),
    sameClipCollisions: collisions.length,
    sameClipCollisionSamples: collisions.slice(0, 10),
    time: new Date().toISOString(),
    mode: 'deterministic-step（stepSim 固定 dt=0.05 推进模拟时间，不受无头浏览器 rAF 后台节流影响）',
    seconds: samples.length,
    textures: tex,
    perNpc: stat,
    bigOwnerAlwaysSingle: samples.every((x) => x.debug.bigOwner === null || typeof x.debug.bigOwner === 'string'),
    bigOwnerSamples: [...new Set(bigOwners)],
    bubblesMax: Math.max(...samples.map((x) => x.bubbles)),
    aiNowRange: [samples[0].aiNow, samples.at(-1).aiNow],
    // 深化轮：转头平滑 / NPC 互看 / 久留反应的运行时证据（不改变 §3.6 判定）
    deepening: {
      lingerFiredTotal: samples.at(-1)?.debug?.lingerFired ?? null,
      socialCountMax: Math.max(...samples.map((x) => x.debug?.socialCount ?? 0)),
      socialSamples: samples.filter((x) => (x.debug?.socialCount ?? 0) > 0).length,
      lookYawActiveSamples: samples.filter((x) => ids.some((id) => Math.abs(x.states[id]?.lookYaw ?? 0) > 0.05)).length,
      lingeringSamples: samples.filter((x) => ids.some((id) => x.states[id]?.lingering)).length,
      lookYawRange: Object.fromEntries(ids.map((id) => [
        id, [Math.min(...samples.map((x) => x.states[id]?.lookYaw ?? 0)), Math.max(...samples.map((x) => x.states[id]?.lookYaw ?? 0))],
      ])),
    },
    samples: samples.map((x) => ({ t: x.t, aiNow: x.aiNow, d: x.debug.bigOwner, b: x.bubbles, s: Object.fromEntries(ids.map((id) => [id, `${x.states[id].mode}/${x.states[id].clip}/${x.states[id].act || '-'}`])) })),
  };
  fs.writeFileSync(path.join(OUT, '60秒连续观察.json'), JSON.stringify(report, null, 2));
  log('已写入 60秒连续观察.json');
  console.log(JSON.stringify({
    pass36: report.pass36,
    distinctActs: Object.fromEntries(ids.map((id) => [id, stat[id].distinctActs])),
    outOfBounds: Object.fromEntries(ids.map((id) => [id, stat[id].outOfBounds])),
    sameClipCollisions: report.sameClipCollisions,
    bigOwnerSamples: report.bigOwnerSamples,
    bubblesMax: report.bubblesMax,
    aiNowRange: report.aiNowRange,
  }, null, 2));
} catch (e) {
  console.error('[observe3] FAILED', e.stack || e.message);
  process.exitCode = 1;
} finally {
  try { s?.close(); } catch {}
  try { if (browser && targetId) await browser.send('Target.closeTarget', { targetId }, 5000); } catch {}
  try { browser?.close(); } catch {}
}
