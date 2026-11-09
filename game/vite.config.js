import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// base: './' 让打包产物可以放在主页任意子路径下（例如 /egg/404/），
// 也方便用 iframe 嵌入。
export default defineConfig({
  base: './',
  // S4：调色板 JSON 直接从 ../美术 读取（dev server 需要放行上级目录）
  server: { fs: { allow: ['..'] } },
  build: {
    rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), characterPreview: fileURLToPath(new URL('./character-preview.html', import.meta.url)) } },
    outDir: 'dist',
    assetsInlineLimit: 8192,
    chunkSizeWarningLimit: 1200,
  },
});
