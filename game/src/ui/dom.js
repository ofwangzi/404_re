// 小 DOM 工具 + 统一的老式浏览器窗口外壳（样式全部在 ui/sys.css）
export function h(tag, attrs = {}, kids = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(kids)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// 紫色圆角窗口：浅紫标题栏 + 红黄绿三点 + 标题 + 右侧胶囊（网址 / 场景名）
export function win({ title, url, cls = '', body = [] }) {
  return h('div', { class: `sw ${cls}`, role: 'dialog', 'aria-label': title }, [
    h('div', { class: 'sw-bar' }, [h('i', { class: 'r' }), h('i', { class: 'y' }), h('i', { class: 'g' }),
      h('b', { class: 'sw-title' }, title), url ? h('span', { class: 'sw-url' }, url) : null]),
    h('div', { class: 'sw-body' }, body),
  ]);
}
// 链接样式的按钮：[ 文本 ]
export const link = (text, onclick, cls = '') => h('button', { class: `lk ${cls}`, type: 'button', onclick }, `[ ${text} ]`);
export const btn = (text, onclick, cls = '') => h('button', { class: `bt ${cls}`, type: 'button', onclick }, text);

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// 逐字打出（msPerChar=0 → 立即）
export async function typeInto(el, text, msPerChar) {
  if (!msPerChar) { el.textContent += text; return; }
  for (const ch of text) { el.textContent += ch; await wait(msPerChar); }
}

export function toast(text, ms = 2200) {
  let el = document.getElementById('sys-toast');
  if (!el) { el = h('div', { id: 'sys-toast' }); document.body.appendChild(el); }
  el.textContent = text; el.style.display = 'block';
  clearTimeout(el._t); if (ms) el._t = setTimeout(() => { el.style.display = 'none'; }, ms);
}
