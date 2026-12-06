import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { aliases } from '../../../tools/aliases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

// Standalone preview for the VFX engine: `pnpm exec vite --config packages/engine-vfx/dev/vite.config.ts`
export default defineConfig({
  root: here,
  resolve: {
    alias: aliases,
  },
  server: {
    port: 5311,
    strictPort: true,
  },
});
