import { sfx } from './audio.js';
import { wait } from './util.js';

// 对白系统
// - say(line)：打字机显示一行，等待玩家推进（点击 / 空格 / 回车），或 auto 毫秒后自动消失
// - play(lines)：顺序播放一组台词，台词数据见 src/data/*.js
// - choose(options)：显示选项，返回选中的下标（鼠标或数字键 1/2/3）
//
// line 字段：
//   who    'ai' | 'human' | 'player' | 'npc'   决定字色与打字音
//   name   说话人显示名（可空）
//   text   台词
//   cps    每秒字数，默认 22
//   pre    出现前停顿（毫秒）
//   auto   自动消失时间（毫秒），设了就不等待玩家
//   fx     'zap' 出现前一声电流
export class Dialogue {
  constructor(root) {
    this.root = root;
    this.box = root.querySelector('.dlg-box');
    this.nameEl = root.querySelector('.dlg-speaker');
    this.textEl = root.querySelector('.dlg-text');
    this.choicesEl = root.querySelector('.dlg-choices');
    this._advance = null;
    this.busy = false;
    const go = (e) => {
      if (this._advance) { e?.preventDefault?.(); this._advance(); }
    };
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Enter') go(e);
    });
    window.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && !e.target.closest('.dlg-choices')) go();
    });
  }

  show() { this.root.classList.remove('hidden'); }
  hide() { this.root.classList.add('hidden'); this.textEl.textContent = ''; this.nameEl.textContent = ''; }

  async say(line) {
    if (typeof line === 'string') line = { who: 'ai', text: line };
    if (line.pre) await wait(line.pre);
    if (line.fx === 'zap') { sfx.zap(undefined, 0.35, 0.25); await wait(380); }
    this.busy = true;
    this.show();
    this.box.classList.remove('done');
    this.nameEl.textContent = line.name || '';
    this.textEl.className = 'dlg-text ' + (line.who || 'ai');
    this.textEl.textContent = '';
    const chars = [...line.text];
    const dt = 1000 / (line.cps || 22);
    let skip = false;
    this._advance = () => { skip = true; };
    for (let i = 0; i < chars.length; i++) {
      if (skip) { this.textEl.textContent = line.text; break; }
      this.textEl.textContent += chars[i];
      if (chars[i].trim() && chars[i] !== '…' && i % 2 === 0) sfx.blip(line.who);
      // 省略号放慢，制造"卡顿"
      await wait(chars[i] === '…' ? dt * 4 : dt);
    }
    this.box.classList.add('done');
    if (line.auto) {
      this._advance = null;
      await wait(line.auto);
    } else {
      await new Promise((res) => { this._advance = res; });
      this._advance = null;
    }
    this.busy = false;
  }

  async play(lines) {
    for (const l of lines) await this.say(l);
    this.hide();
  }

  choose(options) {
    this.show();
    this.box.classList.add('hidden');
    this.choicesEl.innerHTML = '';
    return new Promise((res) => {
      const finish = (i) => {
        window.removeEventListener('keydown', onKey);
        this.choicesEl.innerHTML = '';
        this.box.classList.remove('hidden');
        sfx.blip('player');
        res(i);
      };
      const onKey = (e) => {
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= options.length) finish(n - 1);
      };
      window.addEventListener('keydown', onKey);
      options.forEach((txt, i) => {
        const b = document.createElement('button');
        b.dataset.k = String(i + 1);
        b.textContent = `「${txt}」`;
        b.addEventListener('pointerdown', (e) => { e.stopPropagation(); finish(i); });
        this.choicesEl.appendChild(b);
      });
    });
  }
}
