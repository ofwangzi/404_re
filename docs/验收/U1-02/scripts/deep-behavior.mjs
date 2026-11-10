// 深化轮专项验收：转头平滑 / NPC 互看 / 局部避让 / 玩家久留反应。
// 与 §3.6 的 60 秒观察分开：本脚本主动把玩家移进 6m 并细采样 0.1 秒，
// 用来验证「watch 进入/离开时头不瞬跳」「久留 18s 触发一次性反应」等深化项。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CDP = process.env.CH1_CDP || 'http://127.0.0.1:9333';
const BASE = process.env.CH1_BASE || 'http://127.0.0.1:5173/';
const OUT = process.env.CH1_OUT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[deep-behavior]', ...a);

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
    send(method, params = {}, timeoutMs = 15000) {
      const id = ++seq;
      return new Promise((res, rej) => {
        const timer = setTimeout(() => { pending.delete(id); rej(new Error(`${method} 超时 ${timeoutMs}ms`)); }, timeoutMs);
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
const step = (s, seconds, dt = 0.05) => ev(s, `(() => {
  const r = window.__ch1.stepSim(${seconds}, ${dt});
  return {
    t: r.aiNow,
    states: r.states,
    debug: r.debug,
    bubbles: document.querySelectorAll('.ch1-bubble:not(.ch1-hidden)').length,
  };
})()`);

const ids = ['neil', 'zhang', 'zwhy', 'kezi'];
let browser, s, targetId;
try {
  fs.mkdirSync(OUT, { recursive: true });
  const ver = await (await fetch(`${CDP}/json/version`)).json();
  browser = session(ver.webSocketDebuggerUrl); await browser.ready;
  ({ targetId } = await browser.send('Target.createTarget', { url: 'about:blank' }));
  const list = await (await fetch(`${CDP}/json/list`)).json();
  const target = list.find((t) => t.id === targetId);
  if (!target) throw new Error('找不到新建的 target');
  s = session(target.webSocketDebuggerUrl); await s.ready;
  const errors = [];
  s.ws.onmessage = ((orig) => (e) => {
    orig(e);
    const m = JSON.parse(e.data);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text);
  })(s.ws.onmessage);
  await s.send('Page.enable'); await s.send('Runtime.enable');
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  await s.send('Page.navigate', { url: BASE + '?ch1room=1' });

  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { if (await ev(s, 'typeof window.__ch1 !== "undefined" && typeof window.__ch1.stepSim === "function"')) { ready = true; break; } } catch {}
    await sleep(200);
  }
  if (!ready) throw new Error('window.__ch1.stepSim 未就绪');
  let tex = null;
  for (let i = 0; i < 80; i++) {
    tex = await ev(s, 'window.__ch1.textures()');
    if (tex && (tex.ok > 0 || tex.failed?.length)) break;
    await sleep(200);
  }
  log('页面就绪，贴图', tex?.ok, '失败', tex?.failed?.length ?? '?');
  await sleep(400);

  // ── A. 玩家走进 neil 的 watch 区，且站在其侧后方，让转头目标角明显非零 ──
  // 正前方（0.2,-1.5）时 neil 本来就面朝玩家，desiredLook≈0，测不出平滑过渡。
  await ev(s, 'window.__ch1.teleport(-3.0, -8.5)');
  const enter = [];
  for (let i = 0; i < 30; i++) enter.push(await step(s, 0.1));   // 3 秒细采样
  const yawIn = enter.map((x) => x.states.neil.lookYaw);
  const maxInStep = Math.max(...yawIn.slice(1).map((v, i) => Math.abs(v - yawIn[i])));
  const monotoneIn = yawIn.slice(1).filter((v, i) => Math.abs(v - yawIn[i]) > 0.005).length;
  log('watch 进入：lookYaw', yawIn[0], '→', yawIn.at(-1), '最大单步', maxInStep.toFixed(3));

  // ── B. 保持 24 秒模拟时间，触发 18s 久留阈值 ──
  const lingerSamples = [];
  for (let i = 0; i < 24; i++) lingerSamples.push(await step(s, 1));
  const lingerFired = lingerSamples.at(-1).debug.lingerFired;
  const lingeringFrames = lingerSamples.filter((x) => ids.some((id) => x.states[id].lingering)).length;
  const bubblesMax = Math.max(...lingerSamples.map((x) => x.bubbles));
  log('久留：lingerFired =', lingerFired, '，lingering 采样 =', lingeringFrames, '，同时气泡峰值 =', bubblesMax);

  // ── C. 玩家离开 6m，验证头平滑回正而不是瞬回 ──
  await ev(s, 'window.__ch1.teleport(-0.5, 1.5)');
  const leave = [];
  for (let i = 0; i < 30; i++) leave.push(await step(s, 0.1));
  const yawOut = leave.map((x) => x.states.neil.lookYaw);
  const maxOutStep = Math.max(...yawOut.slice(1).map((v, i) => Math.abs(v - yawOut[i])));
  const monotoneOut = yawOut.slice(1).filter((v, i) => Math.abs(v - yawOut[i]) > 0.005).length;
  log('watch 离开：lookYaw', yawOut[0], '→', yawOut.at(-1), '最大单步', maxOutStep.toFixed(3));

  // ── D. 玩家不在场：NPC 互看、局部避让 ──
  // 互看窗口只有 1.2~2.4 秒，按 1 秒采样会漏掉；这里按 0.25 秒细采样 30 秒。
  const socialSamples = [];
  for (let i = 0; i < 120; i++) socialSamples.push(await step(s, 0.25));
  const socialCountMax = Math.max(...socialSamples.map((x) => x.debug.socialCount ?? 0));
  const socialFrames = socialSamples.filter((x) => (x.debug.socialCount ?? 0) > 0).length;
  const bigOwnerFrames = socialSamples.filter((x) => x.debug.bigOwner).length;
  let minPairDist = Infinity;
  for (const x of socialSamples) {
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = x.states[ids[i]], b = x.states[ids[j]];
      minPairDist = Math.min(minPairDist, Math.hypot(a.x - b.x, a.z - b.z));
    }
  }
  log('互看：峰值 socialCount =', socialCountMax, '，出现采样 =', socialFrames, '，四人两两最近 =', minPairDist.toFixed(2), 'm');

  // lookEase=4、dt=0.05 → 单帧最多收敛目标差的 20%，目标角最大 π 时单帧约 0.63rad；
  // 因此「无瞬跳」阈值取 0.7，同时要求确实发生了转头（首尾差 > 0.25rad）。
  const enterSmooth = maxInStep < 0.7 && monotoneIn >= 3 && Math.abs(yawIn.at(-1) - yawIn[0]) > 0.25;
  const leaveSmooth = maxOutStep < 0.7 && monotoneOut >= 3 && Math.abs(yawOut.at(-1) - yawOut[0]) > 0.25;
  const report = {
    time: new Date().toISOString(),
    mode: 'deterministic-step（stepSim 手动推进；A/C 段 dt=0.1 细采样，B/D 段 dt=1 采样）',
    textures: tex,
    watchEnter: {
      lookYaw: yawIn, maxStep: +maxInStep.toFixed(3), changingSamples: monotoneIn,
      smooth: enterSmooth,
    },
    watchLeave: {
      lookYaw: yawOut, maxStep: +maxOutStep.toFixed(3), changingSamples: monotoneOut,
      smooth: leaveSmooth,
    },
    linger: {
      thresholdSeconds: 18, observedSeconds: 24,
      fired: lingerFired, lingeringSamples: lingeringFrames, bubblesMax,
      triggered: (lingerFired ?? 0) >= 1 && lingeringFrames >= 1,
      bubblesOk: bubblesMax <= 1,
    },
    social: {
      lookCountMax: socialCountMax, samplesWithSocial: socialFrames, observedSeconds: 30,
      bigOwnerFrames, sampleIntervalSeconds: 0.25,
      triggered: socialCountMax >= 1,
    },
    avoid: { minPairDistance: +minPairDist.toFixed(2), note: '观测值：位移时局部排斥，不做寻路' },
    errors,
    pass: enterSmooth && leaveSmooth
      && (lingerFired ?? 0) >= 1 && lingeringFrames >= 1 && bubblesMax <= 1
      && socialCountMax >= 1 && errors.length === 0,
  };
  fs.writeFileSync(path.join(OUT, '深化行为验收.json'), JSON.stringify(report, null, 2));
  log('已写入 深化行为验收.json');
  console.log(JSON.stringify({
    pass: report.pass,
    watchEnter: { from: yawIn[0], to: yawIn.at(-1), maxStep: report.watchEnter.maxStep, smooth: report.watchEnter.smooth },
    watchLeave: { from: yawOut[0], to: yawOut.at(-1), maxStep: report.watchLeave.maxStep, smooth: report.watchLeave.smooth },
    linger: { fired: lingerFired, lingeringSamples: lingeringFrames, bubblesMax },
    social: { countMax: socialCountMax, frames: socialFrames },
    avoidMinPairDistance: report.avoid.minPairDistance,
    errors: errors.length,
  }, null, 2));
} catch (e) {
  console.error('[deep-behavior] FAILED', e.stack || e.message);
  process.exitCode = 1;
} finally {
  try { s?.close(); } catch {}
  try { if (browser && targetId) await browser.send('Target.closeTarget', { targetId }, 5000); } catch {}
  try { browser?.close(); } catch {}
}
