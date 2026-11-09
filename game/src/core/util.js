export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];
export const $ = (sel) => document.querySelector(sel);

// 每帧回调的 tween：tween(1000, t => {...})
export function tween(ms, fn, easing = ease) {
  return new Promise((res) => {
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      fn(easing(t), t);
      if (t < 1) requestAnimationFrame(step);
      else res();
    };
    requestAnimationFrame(step);
  });
}

export const GLITCH_CHARS = '404#@%&*?!/\\|[]{}<>=+~^░▒▓█▀▄■□◇◆ΣΞЖ¿¡ERRNULL';
