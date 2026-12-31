import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  test: {
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/e2e/**',
      '**/e2e-prod/**',
      '**/e2e-electron/**',
      'android/**',
    ],
    setupFiles: [path.resolve(__dirname, 'src/testSetup.ts')],
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/**/*.d.ts', 'src/main.tsx', 'src/content/**'],
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: './coverage',
      // Progi ok. 2 p.p. pod stanem z 2026-12 (77.8/69.2/70.2/79.3) — chronią przed regresją.
      thresholds: { statements: 75, branches: 67, functions: 68, lines: 77 },
    },
  },
});
