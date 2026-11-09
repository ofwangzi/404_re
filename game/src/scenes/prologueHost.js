import { SceneManager } from '../core/scene-manager.js';
import { Input } from '../core/input.js';
import { wait } from '../core/util.js';
import { P00, P01 } from './p00_p01.js';
import { FALL } from './fall.js';

// 序章 2D 段的宿主：P-00 黑屏 → P-01 错误请求 → 坠落。复用原 P00/P01 场景代码，给它们需要的 ctx（fx / dom / go / input）。
// onCheckpoint('P-00' | 'P-01') 用来存档；坠落结束 onDone() → 由 router 切进初始房间（P-02）。
export function startPrologue({ from = 'P00', onCheckpoint, onDone, autoClicks = 0 }) {
  const app = document.createElement('div'); app.id = 'app';
  app.innerHTML = '<canvas id="fx2d"></canvas><div id="dom-layer"></div><div id="flash"></div>';
  document.body.appendChild(app);
  const cv = app.querySelector('#fx2d'), g = cv.getContext('2d'), flashEl = app.querySelector('#flash');
  const fit = () => { cv.width = innerWidth; cv.height = innerHeight; }; fit(); addEventListener('resize', fit);
  const fx = {
    g,
    clear() { g.clearRect(0, 0, cv.width, cv.height); },
    flash(a = 0.6, ms = 140) { flashEl.style.transition = 'none'; flashEl.style.opacity = a; requestAnimationFrame(() => { flashEl.style.transition = `opacity ${ms}ms`; flashEl.style.opacity = 0; }); },
    async pixelLines(ms = 600) { // 白色像素线快速横扫
      const t0 = performance.now();
      while (performance.now() - t0 < ms) {
        fx.clear(); g.fillStyle = '#fff';
        for (let i = 0; i < 14; i++) { const y = Math.random() * cv.height, x = Math.random() * cv.width * 0.6; g.fillRect(x, y, cv.width * (0.2 + Math.random() * 0.6), 1 + (Math.random() * 3 | 0)); }
        await wait(16);
      }
      fx.clear();
    },
  };
  const input = new Input(app);
  const ctx = { fx, dom: app.querySelector('#dom-layer'), input, onFallDone: null };
  const mgr = new SceneManager(ctx);
  mgr.register(P00).register(P01).register(FALL);
  const onScene = (e) => { const cp = { P00: 'P-00', P01: 'P-01' }[e.detail]; if (cp) onCheckpoint?.(cp); app.classList.toggle('nocursor', e.detail === 'P00'); };
  addEventListener('scene', onScene);
  let alive = true, last = performance.now();
  const loop = (now) => { if (!alive) return; const dt = Math.min(0.05, (now - last) / 1000); last = now; mgr.update(dt); input.endFrame(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const fall3d = new URLSearchParams(location.search).get('fall3d') !== '0';
  ctx.onFallDone = () => {
    if (!fall3d) { destroy(); onDone?.(); return; } // 旧行为：硬切
    alive = false; // 2D 定在最后一帧，交给 3D 房间后淡出
    onDone?.({ handoff: () => { app.style.transition = 'opacity .6s ease-out'; requestAnimationFrame(() => { app.style.opacity = '0'; }); setTimeout(destroy, 700); } });
  };
  function destroy() { alive = false; removeEventListener('scene', onScene); removeEventListener('resize', fit); mgr.current?.exit?.(ctx); app.remove(); }
  if (from === 'P01') { // 调试直达 P-01：先摆好 404 字样
    ctx.dom.innerHTML = `<div class="err-wrap"><div class="err-404"><span>4</span><span>0</span><span>4</span></div><div class="err-sub">${[...'PAGE NOT FOUND'].map((c) => `<span>${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div></div>`;
  }
  mgr.go(from);
  if (autoClicks && from !== 'P02') (async () => { await wait(from === 'P01' ? 400 : 12500); for (let i = 0; i < autoClicks; i++) { if (mgr.current === P01) P01.click(); await wait(350); } })();
  return { destroy, app };
}
