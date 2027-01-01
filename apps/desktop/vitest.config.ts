import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
      '@allyme/contracts': resolve(import.meta.dirname, '../../packages/contracts/src/index.ts'),
      '@allyme/core/runner': resolve(
        import.meta.dirname,
        '../../packages/core/src/runner/index.ts',
      ),
      '@allyme/core/report': resolve(
        import.meta.dirname,
        '../../packages/core/src/report/index.ts',
      ),
      '@allyme/mcp': resolve(import.meta.dirname, '../../packages/mcp/src/index.ts'),
    },
  },
  test: {
    name: 'desktop',
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
