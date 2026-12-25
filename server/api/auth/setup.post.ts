/**
 * Opens the one-time account setup: takes the password and hands back the TOTP secret to
 * scan. Nothing is usable until setup-confirm proves the authenticator works.
 */
export default defineEventHandler(async (event) => {
  const { setupToken } = useRuntimeConfig()
  const body = await readBody<{ token?: string; password?: string }>(event)

  if (!setupToken) {
    throw createError({ statusCode: 403, statusMessage: 'Setup is closed' })
  }
  if (await isSetUp()) {
    throw createError({ statusCode: 409, statusMessage: 'The account is already set up' })
  }
  if (body.token !== setupToken) {
    throw createError({ statusCode: 403, statusMessage: 'Wrong setup token' })
  }
  if (!body.password || body.password.length < MIN_PASSWORD_LENGTH) {
    throw createError({
      statusCode: 400,
      statusMessage: `The password needs at least ${MIN_PASSWORD_LENGTH} characters`,
    })
  }

  const secret = createTotpSecret()
  await writeAuthState({
    passwordHash: await hashPassword(body.password),
    totp: { secret, confirmed: false },
    passkeys: [],
    sessionVersion: 1,
  })
  return { otpauthUri: totpUri(secret), secret }
})
