import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['tests/e2e/**/*.e2e.test.js'], testTimeout: 90000, hookTimeout: 60000, fileParallelism: false },
});
