import js from '@eslint/js';
import boundaries from 'eslint-plugin-boundaries';
import nextVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.next/**',
      '**/coverage/**',
      'apps/staff/lib/api-types.ts',
      '**/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['apps/api/**/*.ts'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
  },
  // ADR-0001 R2: a module imports only common, its own files and other modules' index.ts.
  {
    files: ['apps/api/src/**/*.ts'],
    plugins: { boundaries },
    settings: {
      'boundaries/root-path': import.meta.dirname,
      'import/resolver': { node: { extensions: ['.ts', '.js'] } },
      // First match wins: anything in src that is not common, db or a module folder is app wiring.
      'boundaries/elements': [
        { type: 'common', pattern: 'apps/api/src/common' },
        { type: 'app', pattern: 'apps/api/src/db' },
        { type: 'module', pattern: 'apps/api/src/*', capture: ['name'] },
        { type: 'app', pattern: 'apps/api/src' },
      ],
    },
    rules: {
      // An unresolved import escapes boundaries; `.js` suffixes on .ts files do not resolve.
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: '^\\.{1,2}/.*\\.js$', message: 'Import without the .js suffix.' }] },
      ],
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            {
              from: { element: { type: 'common' } },
              allow: { to: { element: { type: 'common' } } },
            },
            {
              from: { element: { type: ['app', 'module'] } },
              allow: { to: { element: { type: 'common' } } },
            },
            {
              from: { element: { type: ['app', 'module'] } },
              allow: { to: { element: { type: 'module', fileInternalPath: 'index.ts' } } },
            },
            {
              from: { element: { type: 'module' } },
              allow: {
                to: {
                  element: {
                    type: 'module',
                    captured: { name: '{{ from.element.captured.name }}' },
                  },
                },
              },
            },
            { from: { element: { type: 'app' } }, allow: { to: { element: { type: 'app' } } } },
          ],
        },
      ],
    },
  },
  ...nextVitals.map((c) => ({ ...c, files: ['apps/staff/**/*.{ts,tsx}'] })),
  { settings: { next: { rootDir: `${import.meta.dirname}/apps/staff` } } },
  prettier,
);
