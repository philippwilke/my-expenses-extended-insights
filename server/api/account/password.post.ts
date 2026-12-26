/**
 * Changing the password proves both factors again, and signs every other session out: a
 * password is changed because it may be known to someone else.
 */
export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  const body = await readBody<{ currentPassword?: string; newPassword?: string; code?: string }>(event)
  const key = `password:${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}`

  await checkRateLimit(key, 10)

  if ((body.newPassword ?? '').length < MIN_PASSWORD_LENGTH) {
    throw createError({
      statusCode: 400,
      statusMessage: `The new password needs at least ${MIN_PASSWORD_LENGTH} characters`,
    })
  }

  const passwordOk = await verifyPassword(body.currentPassword ?? '', auth.passwordHash)
  const { valid: codeOk, step } = verifyTotp(auth.totp.secret, body.code ?? '', auth.totp.lastUsedStep)

  if (!passwordOk || !codeOk) {
    await recordFailure(key)
    throw createError({ statusCode: 401, statusMessage: 'Wrong password or code' })
  }

  await clearRateLimit(key)
  const sessionVersion = auth.sessionVersion + 1
  await writeAuthState({
    ...auth,
    passwordHash: await hashPassword(body.newPassword!),
    totp: { ...auth.totp, lastUsedStep: step },
    sessionVersion,
  })

  // The version just moved out from under this browser too, so it is given the new one.
  await startSession(event, sessionVersion)
  return { ok: true }
})
