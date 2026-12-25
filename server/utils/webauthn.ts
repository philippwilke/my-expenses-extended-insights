import { randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'

const CHALLENGE_TTL_MS = 5 * 60 * 1000

const challenges = new Map<string, { challenge: string; expiresAt: number }>()

/**
 * Challenges wait server-side under a random id that the browser sends back, rather than in a
 * cookie: signing in has to work before any cookie exists.
 */
export function storeChallenge(challenge: string): string {
  const id = randomUUID()
  challenges.set(id, { challenge, expiresAt: Date.now() + CHALLENGE_TTL_MS })
  return id
}

export function takeChallenge(id: string): string {
  const entry = challenges.get(id)
  challenges.delete(id)
  for (const [key, { expiresAt }] of challenges) {
    if (expiresAt < Date.now()) challenges.delete(key)
  }
  if (!entry || entry.expiresAt < Date.now()) {
    throw createError({ statusCode: 400, statusMessage: 'The passkey request expired, try again' })
  }
  return entry.challenge
}

/** The relying party is the site itself; behind a proxy, `NUXT_WEBAUTHN_ORIGIN` pins it. */
export function relyingParty(event: H3Event): { id: string; origin: string; name: string } {
  const configured = useRuntimeConfig().webauthnOrigin
  const origin =
    configured || getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin
  return { id: new URL(origin).hostname, origin, name: 'My Expenses Insights' }
}
