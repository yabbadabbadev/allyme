import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
      '@allyme/contracts': resolve(import.meta.dirname, '../contracts/src/index.ts'),
    },
  },
  test: {
    name: 'mcp',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
