import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

/** ② webview 报告：多文件资产（CSP 用 nonce + cspSource，不能是内联 script） */
export default defineConfig({
  base: './',
  resolve: {
    alias: {
      '@core': fileURLToPath(new URL('./src/core', import.meta.url)),
      '@report': fileURLToPath(new URL('./src/report', import.meta.url)),
      '@ext': fileURLToPath(new URL('./src/extension', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist-report',
    emptyOutDir: true,
    target: 'chrome110',
    rollupOptions: { input: 'report-demo.html' },
  },
});
