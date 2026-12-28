import { verifyRegistrationResponse } from '@simplewebauthn/server'
import type { RegistrationResponseJSON, VerifiedRegistrationResponse } from '@simplewebauthn/server'

export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  const body = await readBody<{
    challengeId?: string
    name?: string
    response?: RegistrationResponseJSON
  }>(event)

  if (!body.challengeId || !body.response) {
    throw createError({ statusCode: 400, statusMessage: 'Incomplete passkey response' })
  }

  const { id, origin } = relyingParty(event)
  const expectedChallenge = await takeChallenge(body.challengeId)

  // A response whose fields are all there but decode to nothing makes the library throw
  // instead of reporting an unverified result. That is still the caller's own input, so it
  // is answered like any other unusable passkey response rather than as a server error.
  let verification: VerifiedRegistrationResponse
  try {
    verification = await verifyRegistrationResponse({
      response: body.response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: id,
    })
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'The passkey could not be verified' })
  }

  const credential = verification.registrationInfo?.credential
  if (!verification.verified || !credential) {
    throw createError({ statusCode: 400, statusMessage: 'The passkey could not be verified' })
  }
  if (auth.passkeys.some((passkey) => passkey.id === credential.id)) {
    throw createError({ statusCode: 409, statusMessage: 'This passkey is already registered' })
  }

  auth.passkeys.push({
    id: credential.id,
    publicKey: Buffer.from(credential.publicKey).toString('base64url'),
    counter: credential.counter,
    transports: credential.transports,
    name: (body.name || 'Passkey').slice(0, 60),
    createdAt: new Date().toISOString(),
  })
  await writeAuthState(auth)
  return { ok: true }
})
