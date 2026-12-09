// 回归检查：不带 ?ch1room=1 时仍然走序章，且第一章房间模块完全没有被加载。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const CDP = process.env.CH1_CDP || 'http://127.0.0.1:9333';
const BASE = process.env.CH1_BASE || 'http://127.0.0.1:5173/';
const OUT = process.env.CH1_OUT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function session(url) {
  const ws = new WebSocket(url); const pending = new Map(); let seq = 0;
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const ready = new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  return { ready, ws, send(method, params = {}) { const id = ++seq; return new Promise((res, rej) => { pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); }); }, close() { ws.close(); } };
}
const ev = async (s, expression) => { const r = await s.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };
const ver = await (await fetch(`${CDP}/json/version`)).json();
const browser = session(ver.webSocketDebuggerUrl); await browser.ready;
const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
const list = await (await fetch(`${CDP}/json/list`)).json();
const s = session(list.find((t) => t.id === targetId).webSocketDebuggerUrl); await s.ready;
const errors = [];
await s.send('Page.enable'); await s.send('Runtime.enable'); await s.send('Log.enable');
s.ws.onmessage = ((orig) => (e) => { orig(e); const m = JSON.parse(e.data); if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.text); })(s.ws.onmessage);
await s.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 900, deviceScaleFactor: 1, mobile: false });
await s.send('Page.navigate', { url: BASE });
await sleep(6000);
const r = await ev(s, `({
  ch1: typeof window.__ch1,
  ch1Root: !!document.querySelector('#ch1-root'),
  ui: !!document.querySelector('#ui'),
  canvas: !!document.querySelector('#gl'),
  title: document.title,
})`);
const shot = await s.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
fs.writeFileSync(path.join(OUT, '13_序章回归.png'), Buffer.from(shot.data, 'base64'));
const out = { time: new Date().toISOString(), url: BASE, ...r, errors };
fs.writeFileSync(path.join(OUT, '序章回归.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
s.close(); await browser.send('Target.closeTarget', { targetId }).catch(() => {}); browser.close();
