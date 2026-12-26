/** The new secret takes over only once the device built from it produces a working code. */
export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  const body = await readBody<{ code?: string }>(event)

  if (!auth.pendingTotpSecret) {
    throw createError({ statusCode: 409, statusMessage: 'No second factor is being replaced' })
  }

  const { valid, step } = verifyTotp(auth.pendingTotpSecret, body.code ?? '', undefined)
  if (!valid) throw createError({ statusCode: 401, statusMessage: 'Wrong code' })

  await writeAuthState({
    ...auth,
    totp: { secret: auth.pendingTotpSecret, confirmed: true, lastUsedStep: step },
    pendingTotpSecret: undefined,
  })
  return { ok: true }
})
