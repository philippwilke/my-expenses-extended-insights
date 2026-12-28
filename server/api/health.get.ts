/**
 * The delivery keeps a release only once this reports its version, so it answers without a
 * session and without touching the data directory.
 */
export default defineEventHandler(() => ({
  status: 'ok',
  version: useRuntimeConfig().appVersion,
}))
