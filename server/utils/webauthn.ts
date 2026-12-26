import { randomUUID } from 'node:crypto'
import type { H3Event } from 'h3'

const CHALLENGE_TTL_MS = 5 * 60 * 1000

interface StoredChallenge {
  challenge: string
  expiresAt: number
}

const challengesPath = () => dataPath('webauthn-challenges.json')

/**
 * Kept on disk rather than in the process, for the same reason as the rate limits: Passenger
 * may answer the second request of a passkey exchange from another application process, and it
 * stops processes that go idle. A challenge only that one process knew then looks expired when
 * nothing has expired, and both signing in and registering fail at the last step.
 *
 * Read and written per call. Two exchanges starting in the same millisecond can lose one
 * challenge that way; the browser's next attempt starts a fresh one, which is cheaper than a
 * lock would be for a file that holds at most a handful of five-minute entries.
 */
async function readChallenges(): Promise<Map<string, StoredChallenge>> {
  const stored = await readJsonFile<Record<string, StoredChallenge>>(challengesPath())
  return new Map(Object.entries(stored ?? {}))
}

/** Expired entries go on every write, so abandoned exchanges do not pile up. */
async function writeChallenges(challenges: Map<string, StoredChallenge>): Promise<void> {
  const now = Date.now()
  const live = [...challenges].filter(([, entry]) => entry.expiresAt > now)
  await writeJsonFile(challengesPath(), Object.fromEntries(live))
}

/**
 * Challenges wait server-side under a random id that the browser sends back, rather than in a
 * cookie: signing in has to work before any cookie exists.
 */
export async function storeChallenge(challenge: string): Promise<string> {
  const id = randomUUID()
  const challenges = await readChallenges()
  challenges.set(id, { challenge, expiresAt: Date.now() + CHALLENGE_TTL_MS })
  await writeChallenges(challenges)
  return id
}

export async function takeChallenge(id: string): Promise<string> {
  const challenges = await readChallenges()
  const entry = challenges.get(id)
  // Removed whether or not it still counts: a challenge answers exactly one request.
  if (challenges.delete(id)) await writeChallenges(challenges)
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
