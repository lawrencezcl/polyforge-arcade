import { defineConfig } from 'vitest/config';
import { aliases } from './tools/aliases.mjs';

export default defineConfig({
  resolve: {
    alias: aliases,
  },
  test: {
    include: ['**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**', '**/dist/**'],
  },
});
