// https://nuxt.com/docs/api/configuration/nuxt-config
import { createRequire } from 'node:module'

/**
 * @nuxt/eslint is tooling: it generates the flat config `eslint.config.mjs` builds on, and
 * nothing it adds reaches the delivered server. A production install (`npm ci --omit=dev`)
 * therefore does not have it, and the build has to go on without it rather than fail.
 */
function lintModuleIfInstalled(): string[] {
  try {
    createRequire(import.meta.url).resolve('@nuxt/eslint')
    return ['@nuxt/eslint']
  } catch {
    return []
  }
}

export default defineNuxtConfig({
  modules: lintModuleIfInstalled(),

  compatibilityDate: '2026-01-01',

  devtools: { enabled: true },

  components: [{ path: '~/components', pathPrefix: false }],

  css: ['~/assets/styles/tokens.css', '~/assets/styles/components.css'],

  runtimeConfig: {
    /** The release's version, reported at /api/health; set by the Package workflow at build time. */
    appVersion: process.env.APP_VERSION || 'development',
    /** Uploaded exports and credentials, written at runtime and kept outside the build. */
    dataDir: '.data',
    /** Seals the session cookie; at least 32 random characters. */
    sessionPassword: '',
    /** Only `false` for local testing over plain HTTP on another host than localhost. */
    sessionCookieSecure: true,
    /** Allows the one-time account setup while set; remove it afterwards. */
    setupToken: '',
    /** The public origin passkeys are bound to (e.g. https://example.com). Required on every
     *  stage: unset, passkeys fall back to loopback, which no browser reaches from outside. */
    webauthnOrigin: '',
    /** Converted amounts come from this service. The browser used to carry the key in its
     *  own source; it stays on the server now, and past months are cached beside the data. */
    exchangeRateBaseUrl: 'https://api.phiwi.de/exchange-rates/v1/EUR',
    exchangeRateKey: '',
    /** How many bytes of exports the data directory may hold in total. The per-file limit
     *  alone cannot stop a signed-in session from filling the disk, and auth.json shares
     *  that disk, so a full one would also break the account. Sized for the hosting package. */
    maxStoredBytes: 200 * 1024 * 1024,
  },

  nitro: {
    output: { dir: process.env.NUXT_OUTPUT_DIR || '.output' },
  },

  typescript: { strict: true },
})
