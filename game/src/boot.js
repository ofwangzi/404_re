// 入口引导：默认仍然加载原序章 main.js（一行流程都不改）；
// 只有 ?ch1room=1 时改走 U1-01 第一章房间的独立场景。
const params = new URLSearchParams(location.search);
if (params.get('ch1room') === '1') {
  import('./ch1room/main.js').then(({ startCh1Room }) => startCh1Room());
} else {
  import('./main.js');
}
