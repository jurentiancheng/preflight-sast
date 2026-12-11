import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@core': fileURLToPath(new URL('./src/core', import.meta.url)),
      '@report': fileURLToPath(new URL('./src/report', import.meta.url)),
      '@ext': fileURLToPath(new URL('./src/extension', import.meta.url)),
    },
  },
  esbuild: { jsx: 'automatic' },
  test: { environment: 'node', include: ['tests/**/*.test.{ts,tsx}'] },
});
