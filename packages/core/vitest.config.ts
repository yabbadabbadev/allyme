import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    name: 'core',
    environment: 'node',
    include: ['src/**/*.node.test.ts', 'src/**/*.test.ts'],
  },
});
