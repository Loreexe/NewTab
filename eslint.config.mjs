import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: [
      'node_modules/**',
      'artifacts/**',
      'docs/**',
      'src/shared/marked.min.js'
    ]
  },
  // Runtime dell'estensione: ES Modules nativi (niente bundler).
  // Regole volutamente compatibili con il codice storico in src/.
  {
    files: ['src/**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        chrome: 'readonly'
      }
    },
    rules: {
      'no-undef': 'error',
      'no-unreachable': 'error',
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-dupe-else-if': 'error',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error'
    }
  },
  // Tooling, test e configurazioni Node (ESM).
  {
    files: ['tools/**/*.mjs', 'tests/**/*.mjs', '*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.node
      }
    },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }]
    }
  },
  // L'harness esegue callback page.evaluate()/waitForFunction() nel contesto browser.
  {
    files: ['tools/harness/extension.mjs', 'tools/screenshots.mjs', 'tools/verify-phase1.mjs', 'tools/verify-phase2.mjs', 'tools/verify-phase3.mjs', 'tools/verify-phase4.mjs', 'tools/verify-phase6.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
        chrome: 'readonly'
      }
    }
  }
];
