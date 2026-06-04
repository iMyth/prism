import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.{js,ts}', 'test/**/*.test.{js,ts}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,ts}'],
      exclude: ['src/**/__tests__/**', 'src/boot.js', 'src/types/**'],
    },
    testTimeout: 10_000,
    hookTimeout: 10_000,
  },
});
