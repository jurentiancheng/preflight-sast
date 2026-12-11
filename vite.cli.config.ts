import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';

/** ② 命令行（pre-commit 钩子）：CJS，node: 内置模块 external，产物 dist/preflight-cli.cjs */
export default defineConfig({
  resolve: {
    alias: {
      '@core': fileURLToPath(new URL('./src/core', import.meta.url)),
      '@report': fileURLToPath(new URL('./src/report', import.meta.url)),
      '@ext': fileURLToPath(new URL('./src/extension', import.meta.url)),
    },
  },
  build: {
    lib: { entry: 'src/cli.ts', formats: ['cjs'], fileName: () => 'preflight-cli.cjs' },
    outDir: 'dist',
    emptyOutDir: false,
    target: 'node18',
    sourcemap: false,
    minify: true,
    rollupOptions: { external: [/^node:/] },
  },
});
