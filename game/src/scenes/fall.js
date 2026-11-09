import { sfx } from '../core/audio.js';
import { GLITCH_CHARS } from '../core/util.js';

// P-01 后半：坠落段（执行版 §2，约 10 秒，玩家不可移动）。
// 时间轴是纯函数 render(t)，?fall=<秒> 可冻结在任意时刻截图。
// 漂浮物依次从下往上掠过（镜头在往下追）；最后一帧金发背影只出现 0.2 秒（用户 11/3 定：保留）。
// 鼠标只能让视角稍微偏一点（视差）。结尾：聚合体落向下方的蓝色出生圆环 → 进入初始房间（P-02）。
export const FALL_DUR = 10.4;
const FALL3D = new URLSearchParams(location.search).get('fall3d') !== '0'; // ?fall3d=0：旧的 2D 落地 + 硬切
const FLOATERS = [ // [开始, 结束, 横向位置 %, 类名, html]
  [0.7, 2.2, 24, 'fo-btn', '提交<small>element deleted</small>'],
  [1.9, 3.4, 76, 'fo-map', ''],
  [3.1, 4.5, 20, 'fo-eye', ''],
  [4.2, 5.7, 78, 'fo-chat', '在吗？<small>2019-07-12 23:58 · 未送达</small>'],
  [5.4, 6.9, 26, 'fo-bone', '<svg viewBox="0 0 60 95" fill="none" stroke="#d8d4ca" stroke-width="3" stroke-linecap="round"><circle cx="30" cy="10" r="7"/><path d="M30 17v34M30 25l-16 12M30 25l18-6 4 18M30 51l-12 22-6 18M30 51l10 20 14-4"/></svg>'],
  [6.6, 8.1, 72, 'fo-sign', 'SOUTH'],
  [8.45, 8.65, 66, 'fo-gold', '<svg viewBox="0 0 75 130"><path d="M20 128l3-58c-10-4-14-12-12-20 2-9 9-14 18-15h22c9 1 16 6 18 15 2 8-2 16-12 20l3 58z" fill="#2b2833"/><path d="M14 40c-4-16 6-30 22-33 16-3 30 4 33 18 2 8-2 15-6 18l-4-10-4 9-5-11-4 10-6-12-4 11-6-10-4 11-5-8z" fill="#E2B850"/><path d="M10 30l8-6M64 22l9-4M22 12l-4-9M52 9l6-7" stroke="#E2B850" stroke-width="4" stroke-linecap="round"/></svg>'],
];

export const FALL = {
  id: 'P02', // 场景管理器里接在 P01 后面（P01 崩坏结束会 go('P02')）
  enter(ctx) {
    const { dom } = ctx;
    dom.innerHTML = '';
    const q = new URLSearchParams(location.search);
    this.freeze = q.has('fall') ? parseFloat(q.get('fall')) : null;
    this.ctx = ctx; this.t = 0; this.done = false;
    const root = document.createElement('div'); root.className = 'fall';
    const world = document.createElement('div'); world.className = 'fall-world'; root.append(world);
    // 背景下坠条纹：字符往上掠
    this.streaks = [];
    for (let i = 0; i < 60; i++) { const s = document.createElement('div'); s.className = 'streak'; s.textContent = GLITCH_CHARS[(i * 7) % GLITCH_CHARS.length]; s.dataset.x = (i * 37) % 100; s.dataset.sp = 0.35 + ((i * 13) % 10) / 14; s.dataset.o = ((i * 29) % 100) / 100; world.append(s); this.streaks.push(s); }
    // 漂浮物
    this.fos = FLOATERS.map(([a, b, x, cls, html]) => { const e = document.createElement('div'); e.className = 'fo ' + cls; e.innerHTML = html; e.style.left = x + '%'; world.append(e); return { a, b, e }; });
    // 玩家自己：404 字符 + 断裂图标 + 透明贴图棋盘格 + 乱码的聚合体
    const agg = document.createElement('div'); agg.className = 'agg'; world.append(agg);
    this.bits = [];
    const glyphs = '404404??#%&ERRNULL░▒▓█';
    for (let i = 0; i < 34; i++) {
      const k = i % 9 === 0 ? 'i' : 'span'; const b = document.createElement(k);
      if (k === 'span') { b.textContent = glyphs[i % glyphs.length]; if (i % 5 === 1) b.className = 'm'; if (i % 7 === 3) b.className = 'c'; } else if (i % 18 === 0) b.className = 'bi';
      agg.append(b); this.bits.push({ b, a: i * 2.399, r: 18 + (i * 17) % 70, ph: i * 0.7, sz: 0.7 + ((i * 11) % 9) / 12 });
    }
    this.agg = agg;
    const land = document.createElement('div'); land.className = 'land'; world.append(land); this.land = land;
    this.world = world; dom.append(root);
    this.stopWind = sfx.wind();
    this.render(this.freeze ?? 0);
  },
  render(t) {
    const H = innerHeight, mx = (this.ctx.input.mouse.x / innerWidth - 0.5) || 0, my = (this.ctx.input.mouse.y / innerHeight - 0.5) || 0;
    const slow = Math.max(0, Math.min(1, (t - 8.9) / 1.2)); // 最后 1.2 秒：像落进无底的水，慢慢停住
    this.world.style.transform = `translate(${-mx * 24}px, ${-my * 16}px) rotate(${mx * 1.5}deg)`;
    this.streaks.forEach((s) => { const y = 1 - ((t * s.dataset.sp * (1 - slow * 0.85) + +s.dataset.o) % 1); s.style.left = s.dataset.x + '%'; s.style.top = y * 110 - 5 + '%'; });
    for (const f of this.fos) {
      const k = (t - f.a) / (f.b - f.a); f.e.style.display = k >= 0 && k <= 1 ? 'block' : 'none';
      // 金发背影：不移动、不加任何强调，0.2 秒内只闪现一下
      f.e.style.top = f.e.classList.contains('fo-gold') ? '40%' : `${110 - k * 130}%`;
    }
    const morph = t * 1.3;
    this.bits.forEach((p, i) => {
      const r = p.r * (1 + 0.18 * Math.sin(morph + p.ph)) * (1 - slow * 0.25);
      const a = p.a + Math.sin(morph * 0.5 + i) * 0.25;
      p.b.style.left = Math.cos(a) * r + 'px'; p.b.style.top = Math.sin(a) * r * 1.15 + 'px';
      p.b.style.transform = `translate(-50%,-50%) scale(${p.sz}) rotate(${Math.sin(morph + i) * 25}deg)`;
      p.b.style.opacity = (Math.sin(t * 9 + i * 3) > -0.92) ? 1 : 0.2;
    });
    if (FALL3D) { this.agg.style.top = `${46 + slow * 8}%`; this.land.style.opacity = '0'; } // 接 3D：乱码团不停在 2D 圆环上，继续往下交给 3D
    else { this.agg.style.top = `${46 + slow * 26}%`; this.land.style.opacity = String(slow); }
    this.root?.style;
  },
  update(dt) {
    if (this.freeze !== null) { this.render(this.freeze); return; }
    if (this.done) return;
    this.t += dt; this.render(this.t);
    if (this.t >= FALL_DUR) { this.done = true; this.stopWind?.(); this.ctx.onFallDone?.(); }
  },
  exit(ctx) { this.stopWind?.(); ctx.dom.innerHTML = ''; },
};
