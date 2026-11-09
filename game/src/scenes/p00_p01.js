const RETRY_HINT = new URLSearchParams(location.search).get('retry_hint') !== '0';
import { sfx } from '../core/audio.js';
import { wait, rand, pick, tween, GLITCH_CHARS } from '../core/util.js';

// ———————————————— P-00 黑屏之前 ————————————————
export const P00 = {
  id: 'P00',
  async enter(ctx) {
    const { fx, dom } = ctx;
    dom.innerHTML = '';
    await wait(2000); // 完全黑屏，让玩家以为页面没加载出来

    // 远处的机械键盘：先慢，后越来越快
    let t = sfx.now + 0.1;
    const plan = [0, 0.9, 0.8, 0.15];
    for (const d of plan) { t += d; sfx.key(t, 0.18); }
    let gap = 0.5;
    while (gap > 0.045) {
      t += gap * rand(0.6, 1.3);
      sfx.key(t, rand(0.12, 0.28));
      gap *= 0.88;
    }
    for (let i = 0; i < 40; i++) { t += rand(0.04, 0.09); sfx.key(t, rand(0.15, 0.3)); }
    const typingEnd = t;
    await wait((typingEnd - sfx.now) * 1000 + 900);

    sfx.sigh();            // 很轻的叹气
    await wait(1700);
    sfx.slam();            // 啪——
    await wait(140);
    sfx.zap(undefined, 0.9, 0.4); // 刺耳电流
    await fx.pixelLines(650);

    // 404 PAGE NOT FOUND
    dom.innerHTML = `
      <div class="err-wrap">
        <div class="err-404"><span>4</span><span>0</span><span>4</span></div>
        <div class="err-sub">${[...'PAGE NOT FOUND'].map((c) => `<span>${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div>
      </div>`;
    await wait(3000); // 稳定停留 3 秒
    ctx.go('P01');
  },
};

// ———————————————— P-01 错误请求 ————————————————
const ERR_TEXTS = ['ERR_CONNECTION_RESET', 'undefined', 'NaN', 'Failed to load resource', 'null', '???',
  'Uncaught TypeError', 'net::ERR_ABORTED', 'GET /?? 404', 'retrying…', 'Segmentation fault', '[object Object]'];

export const P01 = {
  id: 'P01',
  enter(ctx) {
    this.ctx = ctx;
    this.clicks = 0;
    this.agit = 0;
    this.collapsing = false;
    this.t = 0;
    this.lastClick = 0;
    this.spans = [...ctx.dom.querySelectorAll('.err-404 span')];
    this.sub = ctx.dom.querySelector('.err-sub');
    this.pops = [];
    this.initNoise();
    this.onDown = (e) => { if (e.button === 0) this.click(); };
    window.addEventListener('pointerdown', this.onDown);
  },
  exit(ctx) {
    window.removeEventListener('pointerdown', this.onDown);
    ctx.fx.clear();
    ctx.dom.innerHTML = '';
  },
  initNoise() {
    this.noise = [];
    for (let i = 0; i < 220; i++) this.noise.push({ ox: 0, oy: 0, x: 0, y: 0, s: rand(2, 5), on: Math.random() });
    this.layoutNoise();
  },
  layoutNoise() {
    const r = this.ctx.dom.querySelector('.err-404').getBoundingClientRect();
    for (const p of this.noise) {
      // 落在字符之间的缝隙附近
      p.ox = rand(r.left - 20, r.right + 20);
      p.oy = rand(r.top + r.height * 0.1, r.bottom - r.height * 0.1);
      p.x = p.ox; p.y = p.oy;
    }
  },
  click() {
    if (this.collapsing) return;
    this.clicks++; this.lastClick = this.t;
    const { fx } = this.ctx;
    if (this.clicks === 1) return; // 第一次：没有反应
    if (this.clicks === 2) { fx.flash(0.5, 140); sfx.zap(undefined, 0.15, 0.2); return; }
    if (this.clicks === 3) { this.popup('ERROR', 50, 30, false, 99999); sfx.zap(undefined, 0.2, 0.25); return; }
    if (this.clicks === 4) { this.popup('UNKNOWN REQUEST', 46, 70, true, 99999); sfx.zap(undefined, 0.3, 0.3); return; }
    this.collapse();
  },
  popup(text, xPct, yPct, red, life = 1500) {
    const el = document.createElement('div');
    el.className = 'err-pop' + (red ? ' red' : '');
    el.textContent = text;
    el.style.left = xPct + '%';
    el.style.top = yPct + '%';
    this.ctx.dom.appendChild(el);
    const p = { el, die: this.t + life / 1000 };
    this.pops.push(p);
    return p;
  },
  async collapse() {
    this.collapsing = true;
    const { dom, fx } = this.ctx;
    const app = document.getElementById('app');
    app.classList.add('shake');
    sfx.zap(undefined, 1.0, 0.45);
    fx.flash(0.7, 200);
    await wait(700);
    app.classList.remove('shake');
    this.pops.forEach((p) => p.el.remove());
    this.pops = [];
    // 系统信息
    const sys = document.createElement('div');
    sys.className = 'err-sys';
    dom.appendChild(sys);
    dom.querySelector('.err-wrap').style.opacity = '0.15';
    const lines = ['TARGET PAGE：UNKNOWN', '', 'SOURCE：UNKNOWN', '', 'VISITOR ID：NULL', '', 'BODY DATA：MISSING'];
    for (const l of lines) {
      sys.textContent += l + '\n';
      if (l) { sfx.blip('ai'); await wait(420); }
    }
    await wait(1600);
    sys.remove();
    dom.querySelector('.err-wrap').style.opacity = '1';
    await wait(300);

    // 404 字符像失去重力一样脱落：先一个 4，然后 0，然后大量字符
    const subSpans = [...this.sub.querySelectorAll('span')];
    const extra = [];
    const fall = (el, delay, spin) => {
      el.style.transition = 'none';
      const v = { y: 0, vy: rand(-40, 0), r: 0, vr: spin };
      setTimeout(() => {
        const t0 = performance.now();
        let last = t0;
        const step = (now) => {
          const dt = (now - last) / 1000; last = now;
          v.vy += 1400 * dt; v.y += v.vy * dt; v.r += v.vr * dt;
          el.style.transform = `translateY(${v.y}px) rotate(${v.r}deg)`;
          if (v.y < innerHeight * 1.6) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }, delay);
    };
    fall(this.spans[0], 0, rand(-60, 60));
    sfx.zap(undefined, 0.15, 0.2);
    fall(this.spans[1], 650, rand(-90, 90));
    await wait(1100);
    fall(this.spans[2], 0, rand(-90, 90));
    subSpans.forEach((s) => fall(s, rand(0, 400), rand(-200, 200)));
    for (let i = 0; i < 70; i++) {
      const el = document.createElement('div');
      el.className = 'err-pop';
      el.style.border = 'none'; el.style.background = 'none'; el.style.boxShadow = 'none';
      el.style.fontSize = rand(14, 48) + 'px';
      el.style.color = Math.random() < 0.2 ? '#b0407a' : '#cfcbc2';
      el.textContent = pick([...GLITCH_CHARS]);
      el.style.left = rand(0, 100) + '%';
      el.style.top = rand(-5, 60) + '%';
      dom.appendChild(el);
      extra.push(el);
      fall(el, rand(0, 900), rand(-300, 300));
    }
    this.noiseFalling = true;
    await wait(2200);
    // 镜头跟随：画面下沉进入黑暗，切入 3D
    await tween(800, (k) => { dom.style.transform = `translateY(${-k * 40}vh)`; dom.style.opacity = String(1 - k); });
    dom.style.transform = ''; dom.style.opacity = '';
    this.ctx.go('P02');
  },
  update(dt, ctx) {
    this.t += dt;
    const { input, fx } = ctx;
    const moved = input.mouse.moved; input.mouse.moved = 0;
    // 连续移动 → 激动值上升；不动 → 慢慢恢复（静止超过 1.5 秒后恢复得更快，抖动也收住）
    if (moved > 0) this.lastMove = this.t;
    const still = this.t - (this.lastMove ?? 0) > 1.5;
    this.agit = Math.min(1, Math.max(0, this.agit + moved * 0.00035 - dt * (still ? 0.6 : 0.25)));
    // 超时兜底（执行版 §2）：20 秒一次没点，或点了不到 5 次后 15 秒没再点 → 错误文字越冒越多，然后自动崩坏
    if (!this.collapsing && ((this.clicks === 0 && this.t > 20) || (this.clicks > 0 && this.t - this.lastClick > 15))) {
      this.overdue = (this.overdue || 0) + dt; this.agit = Math.max(this.agit, Math.min(1, 0.4 + this.overdue / 2));
      if (this.overdue > 2.5) { this.clicks = 5; this.collapse(); }
    }
    const a = this.collapsing ? 0 : this.agit;
    const base = this.collapsing ? 0 : (still && this.clicks < 2 ? 0.4 : 1.5) + (this.clicks >= 2 ? 1.5 : 0);
    this.spans.forEach((s, i) => {
      if (this.collapsing) return;
      const j = base + a * 10;
      s.style.transform = `translate(${rand(-j, j) * (Math.random() < 0.3 ? 1 : 0.2)}px, ${rand(-j, j) * 0.4}px)`;
      s.style.textShadow = Math.random() < 0.1 + a * 0.5 ? `${rand(-6, 6)}px 0 #b0306e, ${rand(-4, 4)}px 0 #4aa0b0` : 'none';
    });
    // 偶尔把副标题闪成提示，防止玩家一直不点
    if (RETRY_HINT && !this.collapsing && this.t > 12 && this.clicks < 5) { // ?retry_hint=0 关（等用户定删不删）
      const show = Math.random() < 0.015;
      if (show) {
        this.sub.dataset.orig ??= this.sub.innerHTML;
        this.sub.textContent = 'CLICK TO RETRY';
        setTimeout(() => { if (this.sub.dataset.orig) this.sub.innerHTML = this.sub.dataset.orig; }, 120);
      }
    }
    // 激动时冒出错误文字
    if (!this.collapsing && a > 0.35 && Math.random() < a * 0.12 && this.pops.length < 14) {
      this.popup(pick(ERR_TEXTS), rand(5, 80), rand(5, 90), Math.random() < 0.3, rand(700, 1800));
    }
    this.pops = this.pops.filter((p) => { if (this.t > p.die) { p.el.remove(); return false; } return true; });

    // 紫红噪点：避开光标
    fx.clear();
    if (this.noiseFalling) return;
    const g = fx.g;
    const mx = input.mouse.x, my = input.mouse.y;
    const visible = 0.25 + a * 0.75;
    for (const p of this.noise) {
      if (p.on > visible) continue;
      const dx = p.x - mx, dy = p.y - my;
      const d2 = dx * dx + dy * dy;
      if (d2 < 110 * 110) { const d = Math.sqrt(d2) || 1; p.x += (dx / d) * 9; p.y += (dy / d) * 9; }
      else { p.x += (p.ox - p.x) * 0.05; p.y += (p.oy - p.y) * 0.05; }
      g.fillStyle = Math.random() < 0.7 ? 'rgba(176,48,110,.85)' : 'rgba(120,30,90,.8)';
      g.fillRect(p.x + rand(-1, 1), p.y + rand(-1, 1), p.s, p.s);
    }
  },
};
