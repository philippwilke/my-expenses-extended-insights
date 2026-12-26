/**
 * Password and a second factor, both or nothing: the response never says which of the two was
 * wrong. The second factor is a current TOTP code, or one of the recovery codes - which is
 * spent in the act, so a sheet that has been read over someone's shoulder loses its value.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ password?: string; code?: string; recoveryCode?: string }>(event)
  const auth = await requireAuthState()
  const key = `login:${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}`

  await checkRateLimit(key, 10)

  const passwordOk = await verifyPassword(body.password ?? '', auth.passwordHash)
  const byRecovery = Boolean(body.recoveryCode)

  // Both paths are walked whichever was offered, so the work done does not betray the choice.
  const { valid: codeOk, step } = verifyTotp(auth.totp.secret, body.code ?? '', auth.totp.lastUsedStep)
  const recoveryOk = spendRecoveryCode(auth, body.recoveryCode ?? '')
  const secondFactorOk = byRecovery ? recoveryOk : codeOk

  if (!passwordOk || !secondFactorOk) {
    await recordFailure(key)
    throw createError({ statusCode: 401, statusMessage: 'Wrong password or code' })
  }

  await clearRateLimit(key)
  await writeAuthState({
    ...auth,
    totp: { ...auth.totp, lastUsedStep: byRecovery ? auth.totp.lastUsedStep : step },
  })
  await startSession(event, auth.sessionVersion)
  return { ok: true, usedRecoveryCode: byRecovery, recoveryCodesLeft: unusedRecoveryCodes(auth).length }
})
