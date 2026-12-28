/**
 * Starts moving the second factor to a new device. The secret is only offered here; it does
 * not replace the working one until a code generated from it comes back.
 */
export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  const body = await readBody<{ password?: string }>(event)
  const key = `totp:${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}`

  await checkRateLimit(key, 10)

  if (!await verifyPassword(body.password ?? '', auth.passwordHash)) {
    await recordFailure(key)
    throw createError({ statusCode: 401, statusMessage: 'Wrong password' })
  }

  await clearRateLimit(key)
  const secret = createTotpSecret()
  await writeAuthState({ ...auth, pendingTotpSecret: secret })
  return { secret, uri: totpUri(secret) }
})
