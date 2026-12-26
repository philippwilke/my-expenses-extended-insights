import { verifyAuthenticationResponse } from '@simplewebauthn/server'
import type { AuthenticationResponseJSON, AuthenticatorTransport } from '@simplewebauthn/server'

/**
 * A passkey replaces password and code together: the authenticator already proved possession,
 * and user verification on the device covers the second factor.
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{ challengeId?: string; response?: AuthenticationResponseJSON }>(event)
  const auth = await requireAuthState()
  const key = `passkey:${getRequestIP(event, { xForwardedFor: true }) ?? 'unknown'}`

  await checkRateLimit(key, 10)
  if (!body.challengeId || !body.response) {
    throw createError({ statusCode: 400, statusMessage: 'Incomplete passkey response' })
  }

  const passkey = auth.passkeys.find((candidate) => candidate.id === body.response!.id)
  if (!passkey) {
    await recordFailure(key)
    throw createError({ statusCode: 401, statusMessage: 'Unknown passkey' })
  }

  const { id, origin } = relyingParty(event)
  const verification = await verifyAuthenticationResponse({
    response: body.response,
    expectedChallenge: await takeChallenge(body.challengeId),
    expectedOrigin: origin,
    expectedRPID: id,
    credential: {
      id: passkey.id,
      publicKey: Buffer.from(passkey.publicKey, 'base64url'),
      counter: passkey.counter,
      transports: passkey.transports as AuthenticatorTransport[] | undefined,
    },
  })

  if (!verification.verified) {
    await recordFailure(key)
    throw createError({ statusCode: 401, statusMessage: 'The passkey could not be verified' })
  }

  await clearRateLimit(key)
  passkey.counter = verification.authenticationInfo.newCounter
  await writeAuthState(auth)
  await startSession(event, auth.sessionVersion)
  return { ok: true }
})
