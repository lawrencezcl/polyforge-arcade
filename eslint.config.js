import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  // apps/legacy is excluded entirely: it is the frozen pre-rebuild app, it is
  // not lint-clean, and it will be replaced by the new packages/games/portal.
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'generated-3d/**',
      'coverage/**',
      'apps/legacy/**',
      // `wrangler dev` unpacks a bundle under infra/.wrangler/tmp; it is
      // generated code, not ours to lint.
      '**/.wrangler/**',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  reactHooks.configs.flat.recommended,
  {
    files: ['**/*.tsx'],
    plugins: { 'react-refresh': reactRefresh },
    rules: {
      'react-refresh/only-export-components': ['error', { allowConstantExport: true }],
    },
  },
  {
    // Games are self-contained, headless and deterministic: they may import
    // only the public entry of each @polyforge package. UI, networking and
    // application code stay out (wired in by the host instead), deep imports
    // are forbidden so packages can refactor internally. Test files are
    // exempt: they may use @polyforge/game-sdk/testing.
    files: ['games/**/*.ts', 'games/**/*.tsx'],
    ignores: ['games/**/*.test.ts', 'games/**/*.test.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@polyforge/ui', '@polyforge/ui/**'],
              message:
                'Games must not import the UI package; rendering is wired in by the host/portal. See docs/CONTRACT.md.',
            },
            {
              group: ['@polyforge/net', '@polyforge/net/**'],
              message:
                'Games are headless and deterministic; networking belongs to the host. See docs/CONTRACT.md.',
            },
            {
              group: ['apps/**', '../../apps/**', '../../../apps/**'],
              message: 'Games must not import application code (apps/*); they are standalone packages.',
            },
            {
              group: ['@polyforge/*/!(testing)*'],
              message:
                'Only the public entry of each @polyforge package may be imported; no deep or internal imports.',
            },
            {
              group: ['@polyforge/*/testing'],
              message:
                'Package testing helpers are not public; use @polyforge/game-sdk/testing in *.test.ts files.',
            },
          ],
        },
      ],
    },
  }
);
