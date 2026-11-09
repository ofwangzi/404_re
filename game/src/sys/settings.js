// 设置（策划 §6.2）：所有值都存进存档；现在真正生效的：音量（WebAudio 总线）、CRT/Bloom 开/弱/关、全屏、
// 文字速度（登记失败打字）、鼠标灵敏度（房间转视角、预览拖动）、画质（渲染分辨率）。音乐音量先存着（还没有音乐）；语言只有简体中文。
import { sfx } from '../core/audio.js';
import { DEFAULT_SETTINGS, normalizeSettings } from './save.js';

export const TEXT_SPEED_MS = { slow: 70, normal: 35, fast: 12, instant: 0 }; // 每字毫秒
export const CRT_BLOOM = { on: 1, weak: 0.5, off: 0 }; // 房间 Bloom 强度倍数（on = 定稿效果）
let cur = { ...DEFAULT_SETTINGS };
let hooks = { setBloom: null, setQuality: null };
export const getSettings = () => ({ ...cur });
export function setSettingsHooks(h) { hooks = { ...hooks, ...h }; applySettings(cur, { fullscreen: false }); }

export function applySettings(s, { fullscreen = true } = {}) {
  cur = normalizeSettings(s);
  const root = document.documentElement;
  root.style.setProperty('--vol-master', cur.volume_master);
  root.style.setProperty('--vol-music', cur.volume_music);
  root.style.setProperty('--vol-sfx', cur.volume_sfx);
  root.dataset.crt = cur.crt_effect;
  window.__volume = { master: cur.volume_master, music: cur.volume_music, sfx: cur.volume_sfx };
  if (sfx.master) sfx.master.gain.value = cur.volume_master * cur.volume_sfx; // 现在只有音效总线
  hooks.setBloom?.(CRT_BLOOM[cur.crt_effect]);
  hooks.setQuality?.(cur.quality);
  if (fullscreen) {
    const fs = !!document.fullscreenElement;
    if (cur.fullscreen && !fs) document.documentElement.requestFullscreen?.().catch(() => {});
    if (!cur.fullscreen && fs) document.exitFullscreen?.().catch(() => {});
  }
  return getSettings();
}
// sfx 解锁之后再套一次音量
export async function unlockAudio() { try { await sfx.unlock(); } catch { /* 无头 / 无手势 */ } applySettings(cur, { fullscreen: false }); }
