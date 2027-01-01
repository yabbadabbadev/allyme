import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  optimizeDeps: {
    include: ['@yabbadabbadev/pepito', '@yabbadabbadev/pepito/react', 'msw'],
  },
  test: {
    name: 'ui',
    setupFiles: ['./setupBrowserTests.ts'],
    include: ['src/tests/flows/**/*.browser.test.tsx'],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
});
