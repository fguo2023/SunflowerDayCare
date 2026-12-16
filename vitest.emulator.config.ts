import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/emulator/**/*.test.{ts,mjs}'],
    testTimeout: 30_000,
  },
});
