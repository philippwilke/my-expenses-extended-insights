/**
 * Whether converted amounts are available at all. The browser used to ask the rate service
 * directly, with the key in its own source; it asks the server now, and the key stays here.
 */
export default defineEventHandler(async () => {
  const { exchangeRateBaseUrl, exchangeRateKey } = useRuntimeConfig()
  if (!exchangeRateKey) return { available: false, reason: 'unconfigured' as const }

  const now = new Date()
  const url = new URL(
    `${exchangeRateBaseUrl}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`,
  )
  url.searchParams.set('key', exchangeRateKey)

  try {
    await $fetch(url.toString())
    return { available: true, reason: null }
  } catch {
    return { available: false, reason: 'unreachable' as const }
  }
})
