/**
 * pnpm hook: run the typescript-eslint stack against TypeScript 6.
 *
 * The repo compiler is TypeScript 7 (see package.json), but typescript-eslint
 * 8.x hard-fails when require('typescript') resolves to TS >= 7 and cannot
 * parse with the TS 7 API at all (see
 * https://github.com/typescript-eslint/typescript-eslint/issues/10940).
 * pnpm's overrides/packageExtensions cannot retarget a peer that resolves
 * against the root's typescript@7, so this hook removes the typescript peer
 * from the lint stack and gives every package in it a private pinned
 * typescript@6 dependency instead. The root `typescript` devDependency
 * (used by `tsc` and vitest) is untouched.
 */
module.exports = {
  hooks: {
    readPackage(packageJson) {
      const name = packageJson.name || '';
      const inLintStack =
        name === 'typescript-eslint' || name === 'ts-api-utils' || name.startsWith('@typescript-eslint/');
      if (inLintStack && packageJson.peerDependencies?.typescript) {
        delete packageJson.peerDependencies.typescript;
        packageJson.dependencies = { ...packageJson.dependencies, typescript: '6.0.3' };
      }
      return packageJson;
    },
  },
};
