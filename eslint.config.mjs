// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'
import globals from 'globals'
import htmlParser from '@html-eslint/parser'
import htmlPlugin from '@html-eslint/eslint-plugin'

export default withNuxt(
  { ignores: ['.output/**', '.data/**', 'public_www/**'] },

  // The tools that have not moved into the app yet are still plain browser modules.
  {
    files: ['tests/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser, Chart: 'readonly' },
    },
    rules: { 'no-undef': 'error' },
  },

  // Markup: duplicate ids are the failure mode this codebase is prone to.
  {
    files: ['**/*.html'],
    plugins: { '@html-eslint': htmlPlugin },
    languageOptions: { parser: htmlParser },
    rules: {
      '@html-eslint/no-duplicate-id': 'error',
      '@html-eslint/no-duplicate-attrs': 'error',
      '@html-eslint/require-doctype': 'error',
    },
  },
)
