import { defineConfig } from 'vitest/config';

// Unit + socket integration tests. Browser e2e tests have their own config (vitest.e2e.config.js).
export default defineConfig({
  test: { include: ['shared/tests/**/*.test.js', 'backend/tests/**/*.test.js', 'frontend/tests/**/*.test.js'], testTimeout: 15000 },
});
