import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    // Same origin in development as in production, so the session cookie needs no CORS setup.
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:4000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './test/setup.js',
  },
});
