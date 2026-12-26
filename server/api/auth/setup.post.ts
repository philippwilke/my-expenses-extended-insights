/**
 * Opens the one-time account setup: takes the password and hands back the TOTP secret to
 * scan. Nothing is usable until setup-confirm proves the authenticator works.
 */
export default defineEventHandler(async (event) => {
  const { setupToken } = useRuntimeConfig()
  const body = await readBody<{ token?: string; password?: string }>(event)
  const key = rateLimitKey(event, 'setup')

  if (!setupToken) {
    throw createError({ statusCode: 403, statusMessage: 'Setup is closed' })
  }
  if (await isSetUp()) {
    throw createError({ statusCode: 409, statusMessage: 'The account is already set up' })
  }

  await checkRateLimit(key, SETUP_ATTEMPT_LIMIT)

  if (!secretsMatch(body.token ?? '', setupToken)) {
    await recordFailure(key)
    throw createError({ statusCode: 403, statusMessage: 'Wrong setup token' })
  }
  if (!body.password || body.password.length < MIN_PASSWORD_LENGTH) {
    throw createError({
      statusCode: 400,
      statusMessage: `The password needs at least ${MIN_PASSWORD_LENGTH} characters`,
    })
  }

  // Cleared only once the token has been shown to be right, so a rejected password does not
  // wipe the count a guesser has built up.
  await clearRateLimit(key)

  const secret = createTotpSecret()
  await writeAuthState({
    passwordHash: await hashPassword(body.password),
    totp: { secret, confirmed: false },
    passkeys: [],
    sessionVersion: 1,
  })
  return { otpauthUri: totpUri(secret), secret }
})
