/** What the sign-in screen needs to know before anyone types anything. */
export default defineEventHandler(async (event) => {
  const auth = await readAuthState()
  return {
    setUp: Boolean(auth?.totp.confirmed),
    signedIn: Boolean(await readAppSession(event)),
    hasPasskeys: (auth?.passkeys.length ?? 0) > 0,
    setupOpen: Boolean(useRuntimeConfig().setupToken) && !auth?.totp.confirmed,
  }
})
