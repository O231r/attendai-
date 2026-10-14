import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
  resolve: {
    alias: {
      // fileURLToPath (not URL.pathname) keeps Windows drive
      // letters working — pathname yields "/C:/...".
      '@': fileURLToPath(new URL('.', import.meta.url)),
    },
  },
});