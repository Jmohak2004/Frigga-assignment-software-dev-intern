import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: './test/globalSetup.js',
    hookTimeout: 60_000,
  },
});
