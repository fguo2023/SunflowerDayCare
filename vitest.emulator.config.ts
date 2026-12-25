import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/emulator/**/*.test.{ts,mjs}'],
    testTimeout: 30_000,
    // Several files set up against a just-started emulator at once; the
    // default 10 s hook limit fails the whole start-up on a slow machine.
    hookTimeout: 60_000,
  },
});
