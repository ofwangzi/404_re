// U1-02 CDP 运行时验收：无头 Chrome + Node 22 内置 WebSocket，不依赖 Playwright。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.CH1_BASE || 'http://127.0.0.1:5173/';
const OUT = process.env.CH1_OUT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CDP = process.env.CH1_CDP || 'http://127.0.0.1:9333';
const framesDir = path.join(OUT, '连续帧');
fs.mkdirSync(framesDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function session(url) {
  const ws = new WebSocket(url);
  const pending = new Map();
  const listeners = [];
  let seq = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id); pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    } else if (m.method) for (const f of listeners) f(m.method, m.params || {});
  };
  const ready = new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  return {
    ready, ws,
    on: (f) => listeners.push(f),
    send(method, params = {}) {
      const id = ++seq;
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          pending.delete(id);
          rej(new Error(`${method} 超时（45s）`));
        }, 45000);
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

async function evaluate(s, expression, awaitPromise = false) {
  const r = await s.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise, userGesture: true });
  if (r.exceptionDetails) {
    const d = r.exceptionDetails;
    throw new Error(`${d.text}: ${d.exception?.description || ''}`);
  }
  return r.result.value;
}

async function waitFor(s, expression, ms = 20000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await evaluate(s, expression)) return true; } catch { /* 页面还没就绪 */ }
    await sleep(150);
  }
  throw new Error(`等待超时: ${expression}`);
}

const version = await (await fetch(`${CDP}/json/version`)).json();
const browser = session(version.webSocketDebuggerUrl);
await browser.ready;

async function openPage() {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const list = await (await fetch(`${CDP}/json/list`)).json();
  const t = list.find((x) => x.id === targetId);
  const s = session(t.webSocketDebuggerUrl);
  await s.ready;
  await s.send('Page.enable');
  await s.send('Runtime.enable');
  await s.send('Log.enable');
  await s.send('Network.enable');
  await s.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
  const errors = [];
  const http404 = [];
  s.on((m, p) => {
    if (m === 'Runtime.exceptionThrown') errors.push(`exception: ${p.exceptionDetails.text} ${p.exceptionDetails.exception?.description || ''}`);
    if (m === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(`console: ${p.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    if (m === 'Log.entryAdded' && p.entry.level === 'error') errors.push(`log: ${p.entry.text}`);
    if (m === 'Network.responseReceived' && p.response.status >= 400) http404.push(`${p.response.status} ${p.response.url}`);
    if (m === 'Network.loadingFailed' && !p.canceled) errors.push(`loadingFailed: ${p.errorText}`);
  });
  return { s, targetId, errors, http404 };
}

async function runCase({ name, qs, settle = 2600, shot = true, extra = null }) {
  const { s, targetId, errors, http404 } = await openPage();
  try {
    await s.send('Page.navigate', { url: BASE + qs });
    await waitFor(s, 'typeof window.__ch1 !== "undefined"');
    await evaluate(s, 'window.__ch1.texturesReady.then(() => true)', true);
    await evaluate(s, 'window.__ch1.ready.then(() => true)', true);
    await sleep(settle);
    const data = await evaluate(s, `(() => {
      const c = window.__ch1;
      return {
        params: c.params,
        state: c.state(),
        room: c.room(),
        textures: c.textures(),
        // 深化轮：三档布光（gray / partial / all）与角落点光强度，供 CDP 逐档核对
        lights: typeof c.lights === 'function' ? c.lights() : null,
        npcai: c.npcai(),
        aiDebug: c.aiDebug(),
        npcs: Object.fromEntries(Object.entries(c.npcs()).map(([k,v]) => [k, {
          state: v.state, clip: v.clip, placeholder: v.placeholder, mode: v.mode,
          x: v.x, z: v.z, yaw: v.yaw, clips: v.clips, error: v.error,
        }])),
        debugVisible: !!document.querySelector('.ch1-debug:not(.ch1-hidden)'),
        bubbleVisible: !!document.querySelector('.ch1-bubble:not(.ch1-hidden)'),
      };
    })()`);
    let extraResult = null;
    if (extra) extraResult = await extra(s);
    let png = null;
    if (shot) {
      const r = await s.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      png = path.join(OUT, `${name}.png`);
      fs.writeFileSync(png, Buffer.from(r.data, 'base64'));
    }
    return { name, qs, data, extraResult, errors, http404, png };
  } finally {
    s.close();
    await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  }
}

const cases = [
  { name: '01_默认开场_全灰盒', qs: '?ch1room=1' },
  { name: '02_tint_niel_部分上色', qs: '?ch1room=1&tint=niel' },
  { name: '03_tint_all_全部上色', qs: '?ch1room=1&tint=all' },
  { name: '04_游玩机位', qs: '?ch1room=1&herocam=1' },
  { name: '05_npcai_0_静态', qs: '?ch1room=1&npcai=0', settle: 1200 },
  { name: '06_npcdebug_1', qs: '?ch1room=1&npcdebug=1', settle: 1800 },
  { name: '07_stage_1-1', qs: '?ch1room=1&stage=1-1', settle: 3200 },
  { name: '08_stage_1-2', qs: '?ch1room=1&stage=1-2', settle: 3200 },
  { name: '09_stage_1-3', qs: '?ch1room=1&stage=1-3', settle: 3200 },
  { name: '10_stage_1-B', qs: '?ch1room=1&stage=1-B', settle: 4200 },
  {
    name: '11_交互_走近与对白', qs: '?ch1room=1', settle: 1200,
    extra: async (s) => {
      await evaluate(s, 'window.__ch1.teleport(0.2, -3.4)');
      await sleep(1600);
      const near = await evaluate(s, 'window.__ch1.state()');
      await evaluate(s, 'window.__ch1.pressE("neil")');
      await sleep(700);
      const talking = await evaluate(s, 'window.__ch1.npcai().neil.mode');
      return { near, talking };
    },
  },
  {
    name: '12_跳跃镜像', qs: '?ch1room=1&open=zwhy&tint=zwhy', settle: 1200,
    extra: async (s) => {
      await evaluate(s, 'window.__ch1.teleport(-6.0, 3.0)');
      await sleep(400);
      await s.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ' });
      await s.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ' });
      await sleep(900);
      return await evaluate(s, 'window.__ch1.npcai().zwhy');
    },
  },
];

const onlyFrames = process.env.CH1_ONLY_FRAMES === '1';
const reportPath = path.join(OUT, '运行时复核.json');
const results = onlyFrames && fs.existsSync(reportPath) ? JSON.parse(fs.readFileSync(reportPath, 'utf8')).cases : [];
if (!onlyFrames) {
  for (const c of cases) {
    process.stdout.write(`→ ${c.name} ... `);
    try { const r = await runCase(c); results.push(r); console.log('ok'); }
    catch (e) { results.push({ name: c.name, qs: c.qs, fatal: String(e) }); console.log('FAILED', e.message); }
  }
}

// 连续帧：默认开场 24 秒，每 1.2 秒一张，共 20 帧（代替 mp4 录屏）
const frames = [];
try {
  for (const f of fs.readdirSync(framesDir)) if (/\.(png|jpg)$/i.test(f)) fs.unlinkSync(path.join(framesDir, f));
  const { s, targetId, errors, http404 } = await openPage();
  await s.send('Page.navigate', { url: BASE + '?ch1room=1&npcdebug=1' });
  await waitFor(s, 'typeof window.__ch1 !== "undefined"');
  await evaluate(s, 'window.__ch1.texturesReady.then(() => true)', true);
  await evaluate(s, 'window.__ch1.ready.then(() => true)', true);
  await sleep(1200);
  const moves = [[0.2, -3.2], [-4.2, -0.4], [-6.0, 3.0], [3.8, 1.6], [6.2, -3.0]];
  for (let i = 0; i < 20; i++) {
    if (i % 4 === 0) {
      const [x, z] = moves[Math.min(moves.length - 1, i / 4)];
      await evaluate(s, `window.__ch1.teleport(${x}, ${z})`);
    }
    // 用确定性步进推进 1.2 秒模拟时间，避免无头浏览器后台 rAF 节流导致连续帧静止
    await evaluate(s, 'window.__ch1.stepSim(1.2, 0.04)');
    await sleep(120);
    const r = await s.send('Page.captureScreenshot', { format: 'jpeg', quality: 78, captureBeyondViewport: false });
    const f = path.join(framesDir, `frame_${String(i + 1).padStart(2, '0')}.jpg`);
    fs.writeFileSync(f, Buffer.from(r.data, 'base64'));
    frames.push({ file: path.basename(f), t: +((i + 1) * 1.2).toFixed(1), states: await evaluate(s, 'window.__ch1.npcai()') });
  }
  s.close(); await browser.send('Target.closeTarget', { targetId }).catch(() => {});
  console.log(`→ 连续帧 ${frames.length} 张 ok`);
} catch (e) { console.log('→ 连续帧 FAILED', e.message); }

const report = {
  time: new Date().toISOString(), base: BASE,
  cases: results, frames,
  summary: {
    total: results.length,
    fatal: results.filter((r) => r.fatal).length,
    withErrors: results.filter((r) => r.errors?.length).length,
    with404: results.filter((r) => r.http404?.length).length,
    textureFailures: [...new Set(results.flatMap((r) => r.data?.textures?.failed || []))],
  },
};
fs.writeFileSync(path.join(OUT, '运行时复核.json'), JSON.stringify(report, null, 2));
console.log('\n=== 汇总 ===');
console.log(JSON.stringify(report.summary, null, 2));
for (const r of results) {
  if (r.fatal) { console.log(`✗ ${r.name}: ${r.fatal}`); continue; }
  const t = r.data.textures;
  console.log(`${r.errors.length || r.http404.length ? '!' : '✓'} ${r.name} | 贴图 ok=${t.ok} failed=${t.failed.length} | 异常=${r.errors.length} 404=${r.http404.length} | 阶段=${r.data.params.stage || '-'} | AI=${Object.values(r.data.npcai).map((s) => s.mode).join('/')}`);
  if (r.errors.length) console.log('   ', r.errors.slice(0, 4).join('\n    '));
  if (r.http404.length) console.log('   404:', r.http404.slice(0, 6).join('\n         '));
}
browser.close();
