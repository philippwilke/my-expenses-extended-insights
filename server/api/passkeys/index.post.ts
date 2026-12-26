import { verifyRegistrationResponse } from '@simplewebauthn/server'
import type { RegistrationResponseJSON } from '@simplewebauthn/server'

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
  const verification = await verifyRegistrationResponse({
    response: body.response,
    expectedChallenge: await takeChallenge(body.challengeId),
    expectedOrigin: origin,
    expectedRPID: id,
  })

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
