import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** ③ 静态报告：单文件 → dist-report-static/report-demo.html，双击即看 / 可上 GitHub Pages */
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  resolve: {
    alias: {
      '@core': fileURLToPath(new URL('./src/core', import.meta.url)),
      '@report': fileURLToPath(new URL('./src/report', import.meta.url)),
      '@ext': fileURLToPath(new URL('./src/extension', import.meta.url)),
    },
  },
  build: {
    outDir: 'dist-report-static',
    emptyOutDir: true,
    target: 'chrome110',
    assetsInlineLimit: 100_000_000,
    rollupOptions: { input: 'report-demo.html' },
  },
});
