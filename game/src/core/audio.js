// 程序化音效：先不依赖外部音频文件，全部用 WebAudio 合成。
// 后续美术/音效给到正式素材后，可在这里换成 AudioBuffer 播放。
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
  }
  async unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(this.ctx.destination);
      this._noise = this._makeNoise();
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }
  get ok() { return this.ctx && this.ctx.state === 'running'; }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  _makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  _noiseSrc() {
    const s = this.ctx.createBufferSource();
    s.buffer = this._noise;
    s.loop = true;
    return s;
  }
  _env(g, t, a, peak, dcy) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dcy);
  }

  // 远处机械键盘的一下
  key(t = this.now, vol = 0.25) {
    if (!this.ok) return;
    const n = this._noiseSrc();
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400 + Math.random() * 1600;
    bp.Q.value = 3;
    const g = this.ctx.createGain();
    this._env(g, t, 0.002, vol, 0.04);
    // 让声音"很远"：低通 + 一点点延迟回声
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3800;
    n.connect(bp).connect(g).connect(lp).connect(this.master);
    n.start(t, Math.random());
    n.stop(t + 0.08);
  }

  // 一个很轻的叹气
  sigh(t = this.now) {
    if (!this.ok) return;
    const n = this._noiseSrc();
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(700, t);
    f.frequency.linearRampToValueAtTime(380, t + 1.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.35);
    g.gain.linearRampToValueAtTime(0.0001, t + 1.2);
    n.connect(f).connect(g).connect(this.master);
    n.start(t);
    n.stop(t + 1.3);
  }

  // “啪——”：回车/手掌砸键盘
  slam(t = this.now) {
    if (!this.ok) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    const og = this.ctx.createGain();
    this._env(og, t, 0.003, 0.7, 0.25);
    o.connect(og).connect(this.master);
    o.start(t);
    o.stop(t + 0.35);
    const n = this._noiseSrc();
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 900;
    const ng = this.ctx.createGain();
    this._env(ng, t, 0.001, 0.5, 0.12);
    n.connect(hp).connect(ng).connect(this.master);
    n.start(t);
    n.stop(t + 0.2);
  }

  // 刺耳电流 / 电流杂音
  zap(t = this.now, dur = 0.7, vol = 0.35) {
    if (!this.ok) return;
    const n = this._noiseSrc();
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(60, t);
    const og = this.ctx.createGain();
    og.gain.value = vol * 0.25;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    // 断续感
    for (let i = 0; i < dur * 30; i++) {
      g.gain.setValueAtTime(Math.random() < 0.4 ? 0.0001 : vol * (0.5 + Math.random() * 0.5), t + i / 30);
    }
    g.gain.setValueAtTime(0.0001, t + dur);
    n.connect(hp).connect(g);
    o.connect(og).connect(g);
    g.connect(this.master);
    n.start(t); n.stop(t + dur + 0.05);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // 对白打字音：ai = 稳定电子音，human = 很轻的柔和音
  blip(kind = 'ai') {
    if (!this.ok) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (kind === 'ai') {
      o.type = 'square';
      o.frequency.value = 880 + Math.random() * 60;
      this._env(g, t, 0.002, 0.03, 0.03);
    } else if (kind === 'human') {
      o.type = 'sine';
      o.frequency.value = 300 + Math.random() * 40;
      this._env(g, t, 0.01, 0.025, 0.06);
    } else {
      o.type = 'triangle';
      o.frequency.value = 520 + Math.random() * 40;
      this._env(g, t, 0.004, 0.02, 0.04);
    }
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.1);
  }

  // 白色光点的嗡鸣，返回停止函数
  hum() {
    if (!this.ok) return () => {};
    const t = this.now;
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    o1.frequency.value = 220; o2.frequency.value = 221.7;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.03, t + 2);
    o1.connect(g); o2.connect(g); g.connect(this.master);
    o1.start(); o2.start();
    return () => {
      const s = this.now;
      g.gain.cancelScheduledValues(s);
      g.gain.setValueAtTime(g.gain.value, s);
      g.gain.linearRampToValueAtTime(0.0001, s + 1);
      o1.stop(s + 1.1); o2.stop(s + 1.1);
    };
  }

  // 下坠时的低频风声，返回停止函数
  wind() {
    if (!this.ok) return () => {};
    const n = this._noiseSrc();
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, this.now);
    g.gain.linearRampToValueAtTime(0.12, this.now + 2);
    n.connect(lp).connect(g).connect(this.master);
    n.start();
    return () => {
      const s = this.now;
      g.gain.cancelScheduledValues(s);
      g.gain.setValueAtTime(g.gain.value, s);
      g.gain.linearRampToValueAtTime(0.0001, s + 1.5);
      n.stop(s + 1.6);
    };
  }

  // 素材"咔哒"装上身体
  snap() {
    if (!this.ok) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1200, t);
    o.frequency.exponentialRampToValueAtTime(300, t + 0.06);
    const g = this.ctx.createGain();
    this._env(g, t, 0.002, 0.12, 0.08);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.12);
  }

  // 跳跃落地
  thud() {
    if (!this.ok) return;
    const t = this.now;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
    const g = this.ctx.createGain();
    this._env(g, t, 0.002, 0.25, 0.12);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.2);
  }

  // 推门强光
  whiteout() {
    if (!this.ok) return;
    const t = this.now;
    const n = this._noiseSrc();
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(200, t);
    f.frequency.exponentialRampToValueAtTime(6000, t + 1.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.25, t + 1.4);
    g.gain.linearRampToValueAtTime(0.0001, t + 2.2);
    n.connect(f).connect(g).connect(this.master);
    n.start(t); n.stop(t + 2.3);
  }
}

export const sfx = new Sfx();
