import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'build/**', 'node_modules/**', 'assets/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      eqeqeq: ['error', 'smart'],
      'prefer-const': 'error',
      'no-var': 'error',
    },
  },
  {
    files: ['src/app/**', 'src/worker/**'],
    languageOptions: { globals: { ...globals.browser, __VERSION__: 'readonly' } },
  },
  { files: ['src/core/**'], languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    files: ['bin/**', 'bridge/**', 'scripts/**', 'test/**', 'src/node/**', 'build.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
];
