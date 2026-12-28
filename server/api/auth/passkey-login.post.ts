import { verifyAuthenticationResponse } from '@simplewebauthn/server'
import type {
  AuthenticationResponseJSON,
  AuthenticatorTransport,
  VerifiedAuthenticationResponse,
} from '@simplewebauthn/server'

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
  const expectedChallenge = await takeChallenge(body.challengeId)

  // A response whose fields are all there but decode to nothing makes the library throw
  // instead of reporting an unverified result. It is answered like any other response that
  // does not verify - a failed attempt, not a server error - so it neither reports a 5xx for
  // the caller's own input nor slips past the attempt counter.
  let verification: VerifiedAuthenticationResponse
  try {
    verification = await verifyAuthenticationResponse({
      response: body.response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: id,
      credential: {
        id: passkey.id,
        publicKey: Buffer.from(passkey.publicKey, 'base64url'),
        counter: passkey.counter,
        transports: passkey.transports as AuthenticatorTransport[] | undefined,
      },
    })
  } catch {
    await recordFailure(key)
    throw createError({ statusCode: 401, statusMessage: 'The passkey could not be verified' })
  }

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
