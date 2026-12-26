/**
 * Issues a fresh set and discards whatever was there. The codes are returned exactly once;
 * afterwards only their digests exist, so a lost sheet cannot be reprinted.
 */
export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  const body = await readBody<{ password?: string; code?: string }>(event)
  const key = `recovery:${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}`

  await checkRateLimit(key, 10)

  const passwordOk = await verifyPassword(body.password ?? '', auth.passwordHash)
  const { valid: codeOk, step } = verifyTotp(auth.totp.secret, body.code ?? '', auth.totp.lastUsedStep)

  if (!passwordOk || !codeOk) {
    await recordFailure(key)
    throw createError({ statusCode: 401, statusMessage: 'Wrong password or code' })
  }

  await clearRateLimit(key)
  const { codes, stored } = createRecoveryCodes()
  await writeAuthState({
    ...auth,
    recoveryCodes: stored,
    totp: { ...auth.totp, lastUsedStep: step },
  })
  return { codes }
})
