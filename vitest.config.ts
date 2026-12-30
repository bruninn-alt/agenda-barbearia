import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': path.resolve('src') } },
  test: { include: ['tests/integracao/**/*.test.ts'], globalSetup: ['tests/global.ts'], testTimeout: 20000, hookTimeout: 40000, pool: 'forks', maxWorkers: 4 },
});
