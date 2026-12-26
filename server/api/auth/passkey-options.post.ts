import { generateAuthenticationOptions } from '@simplewebauthn/server'
import type { AuthenticatorTransport } from '@simplewebauthn/server'

/** Offers the registered passkeys for a sign-in; the challenge waits server-side. */
export default defineEventHandler(async (event) => {
  const auth = await requireAuthState()
  if (auth.passkeys.length === 0) {
    throw createError({ statusCode: 409, statusMessage: 'No passkey is registered' })
  }

  const options = await generateAuthenticationOptions({
    rpID: relyingParty(event).id,
    allowCredentials: auth.passkeys.map((passkey) => ({
      id: passkey.id,
      transports: passkey.transports as AuthenticatorTransport[] | undefined,
    })),
    userVerification: 'preferred',
  })
  return { options, challengeId: await storeChallenge(options.challenge) }
})
