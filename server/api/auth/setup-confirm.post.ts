/** Confirms the authenticator really produces the codes, which is what makes the account live. */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ code?: string }>(event)
  const auth = await readAuthState()

  if (!auth) throw createError({ statusCode: 409, statusMessage: 'Setup has not been started' })
  if (auth.totp.confirmed) {
    throw createError({ statusCode: 409, statusMessage: 'The account is already set up' })
  }

  const { valid, step } = verifyTotp(auth.totp.secret, body.code ?? '', auth.totp.lastUsedStep)
  if (!valid) throw createError({ statusCode: 400, statusMessage: 'Wrong code' })

  // The recovery codes are issued here, with the account, rather than waiting for someone to
  // go looking for them: they are worth nothing once the authenticator is already lost.
  const { codes, stored } = createRecoveryCodes()
  await writeAuthState({
    ...auth,
    totp: { ...auth.totp, confirmed: true, lastUsedStep: step },
    recoveryCodes: stored,
  })
  await startSession(event, auth.sessionVersion)
  return { ok: true, recoveryCodes: codes }
})
