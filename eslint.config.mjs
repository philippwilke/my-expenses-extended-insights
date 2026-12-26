// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'
import globals from 'globals'

export default withNuxt(
  { ignores: ['.output/**', '.data/**'] },

  // Specs drive a browser from node, so they legitimately use both sets of globals.
  {
    files: ['tests/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: { 'no-undef': 'error' },
  },
)
