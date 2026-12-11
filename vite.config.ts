import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

/** ① 扩展本体：CJS，vscode 走 external（由宿主提供） */
export default defineConfig({
  resolve: {
    alias: {
      '@core': fileURLToPath(new URL('./src/core', import.meta.url)),
      '@report': fileURLToPath(new URL('./src/report', import.meta.url)),
      '@ext': fileURLToPath(new URL('./src/extension', import.meta.url)),
    },
  },
  build: {
    lib: { entry: 'src/extension/activate.ts', formats: ['cjs'], fileName: () => 'extension.js' },
    outDir: 'dist',
    emptyOutDir: true,
    target: 'node18',
    sourcemap: true,
    minify: true,
    // vscode 由宿主提供；node: 内置模块必须在运行时 require，不能打进产物
    rollupOptions: { external: ['vscode', /^node:/] },
  },
});
