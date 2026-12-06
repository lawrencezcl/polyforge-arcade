import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { aliases } from '../../../tools/aliases.mjs';

const devRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: devRoot,
  plugins: [react()],
  resolve: { alias: aliases },
  server: { port: 5321, strictPort: true },
});
