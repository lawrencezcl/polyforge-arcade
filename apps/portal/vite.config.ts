import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { aliases } from '../../tools/aliases.mjs';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

/**
 * The portal builds to `dist/next/` beside the legacy site's `dist/index.html`
 * until the domain switches over. `PORTAL_BASE` is the one switch: set it to
 * `/` when madeplay.fun moves to the new portal — no build logic changes.
 */
const base = process.env.PORTAL_BASE ?? '/next/';

export default defineConfig({
  root: rootDir,
  base,
  plugins: [react()],
  resolve: { alias: aliases },
  server: { port: 5173 },
  build: {
    outDir: path.resolve(rootDir, '../../dist/next'),
    emptyOutDir: true,
    // Emits .vite/manifest.json; tools/build.mjs and the prerender step read
    // it to attribute output files (first screen, engine block, per game).
    manifest: true,
    rollupOptions: {
      output: {
        // three.js and the engine packages are shared by every game; a named
        // chunk keeps them out of the first-screen budget and cacheable forever.
        // The game-sdk stays in the first screen: it is contract types plus a
        // few tiny helpers, not the engine.
        manualChunks(id: string) {
          if (
            /[\\/]node_modules[\\/]three[\\/]/.test(id) ||
            /packages[\\/](?:engine|engine-input|engine-audio|engine-vfx|engine-physics)[\\/]/.test(id)
          ) {
            return 'engine';
          }
          return undefined;
        },
      },
    },
  },
});
