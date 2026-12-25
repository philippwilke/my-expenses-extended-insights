/**
 * Password and a current TOTP code, both or nothing: the response never says which of the two
 * was wrong, and a used code cannot be replayed inside its window.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ password?: string; code?: string }>(event)
  const auth = await requireAuthState()
  const key = `login:${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}`

  checkRateLimit(key, 10)

  const passwordOk = await verifyPassword(body.password ?? '', auth.passwordHash)
  const { valid: codeOk, step } = verifyTotp(auth.totp.secret, body.code ?? '', auth.totp.lastUsedStep)

  if (!passwordOk || !codeOk) {
    recordFailure(key)
    throw createError({ statusCode: 401, statusMessage: 'Wrong password or code' })
  }

  clearRateLimit(key)
  await writeAuthState({ ...auth, totp: { ...auth.totp, lastUsedStep: step } })
  await startSession(event, auth.sessionVersion)
  return { ok: true }
})
