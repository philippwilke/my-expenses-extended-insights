import { generateRegistrationOptions } from '@simplewebauthn/server'
import type { AuthenticatorTransport } from '@simplewebauthn/server'

/** Registering a passkey needs an existing session: it adds a way in, it is not a way in. */
export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  const { id, name } = relyingParty(event)

  const options = await generateRegistrationOptions({
    rpName: name,
    rpID: id,
    userName: 'account',
    userDisplayName: 'Account',
    attestationType: 'none',
    excludeCredentials: auth.passkeys.map((passkey) => ({
      id: passkey.id,
      transports: passkey.transports as AuthenticatorTransport[] | undefined,
    })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
  })
  return { options, challengeId: await storeChallenge(options.challenge) }
})
