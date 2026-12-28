/**
 * Confirms the authenticator really produces the codes, which is what makes the account live.
 *
 * The setup token has to be shown again here. This route hands out a session and the recovery
 * codes, and the window it stays open in begins with the first call to /api/auth/setup and
 * survives restarts, so a six-digit code on its own would be the whole barrier to taking the
 * account over.
 */
export default defineEventHandler(async (event) => {
  const { setupToken } = useRuntimeConfig()
  const body = await readBody<{ token?: string; code?: string }>(event)
  const auth = await readAuthState()
  // Shared with /api/auth/setup: both guard the same token, so their attempts count together.
  const key = rateLimitKey(event, 'setup')

  if (!auth) throw createError({ statusCode: 409, statusMessage: 'Setup has not been started' })
  if (auth.totp.confirmed) {
    throw createError({ statusCode: 409, statusMessage: 'The account is already set up' })
  }
  if (!setupToken) {
    throw createError({ statusCode: 403, statusMessage: 'Setup is closed' })
  }

  await checkRateLimit(key, SETUP_ATTEMPT_LIMIT)

  if (!secretsMatch(body.token ?? '', setupToken)) {
    await recordFailure(key)
    throw createError({ statusCode: 403, statusMessage: 'Wrong setup token' })
  }

  const { valid, step } = verifyTotp(auth.totp.secret, body.code ?? '', auth.totp.lastUsedStep)
  if (!valid) {
    await recordFailure(key)
    throw createError({ statusCode: 400, statusMessage: 'Wrong code' })
  }

  // The recovery codes are issued here, with the account, rather than waiting for someone to
  // go looking for them: they are worth nothing once the authenticator is already lost.
  const { codes, stored } = createRecoveryCodes()
  await writeAuthState({
    ...auth,
    totp: { ...auth.totp, confirmed: true, lastUsedStep: step },
    recoveryCodes: stored,
  })
  await clearRateLimit(key)
  await startSession(event, auth.sessionVersion)
  return { ok: true, recoveryCodes: codes }
})
