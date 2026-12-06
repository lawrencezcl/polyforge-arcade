import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import { aliases } from '../../../tools/aliases.mjs';

const devDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: devDir,
  resolve: {
    alias: aliases,
  },
  server: {
    port: 5301,
    strictPort: true,
    fs: {
      // Serve the whole worktree so ?url decoder assets and fixtures resolve.
      allow: [fileURLToPath(new URL('../../../', import.meta.url))],
    },
  },
});
