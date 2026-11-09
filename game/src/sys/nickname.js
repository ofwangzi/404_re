// 昵称校验（策划 §2.4）：1–10 个字（中文 / 英文 / 数字都算 1 个），允许中英文、数字、下划线、减号；
// 去首尾空格；全空格或留空 → 默认 404；本地小黑名单。只在本地使用，不上传。
export const NICK_MAX = 10;
export const NICK_DEFAULT = '404';
const ALLOWED = /^[\p{Script=Han}A-Za-z0-9_-]+$/u;
// 本地小黑名单（不区分大小写，包含即拦截；冒充系统身份的词也拦）
export const NICK_BLACKLIST = ['admin', 'root', 'system', 'null', 'undefined', 'fuck', 'shit', 'bitch', 'nigger',
  '管理员', '系统', '官方', '傻逼', '煞笔', '操你', '妈的', '去死', '尼玛'];
const MSG = {
  too_long: `最多 ${NICK_MAX} 个字`,
  bad_char: '只能用中文、英文、数字、_ 和 -',
  blocked: '这个名字不能用',
};

export function validateNickname(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: true, value: NICK_DEFAULT, defaulted: true };
  if ([...s].length > NICK_MAX) return { ok: false, error: 'too_long', message: MSG.too_long };
  if (!ALLOWED.test(s)) return { ok: false, error: 'bad_char', message: MSG.bad_char };
  const low = s.toLowerCase();
  if (NICK_BLACKLIST.some((w) => low.includes(w))) return { ok: false, error: 'blocked', message: MSG.blocked };
  return { ok: true, value: s };
}
