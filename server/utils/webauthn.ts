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

/**
 * The relying party is the site itself, and the server alone decides which one it is: W3C
 * WebAuthn Level 2 §13.4.1 puts that decision server-side. Reading it from `Host` or
 * `X-Forwarded-Host` would hand the caller the id a passkey gets bound to wherever a proxy
 * does not normalise those headers, so `NUXT_WEBAUTHN_ORIGIN` pins it everywhere it is set.
 *
 * Without it, the origin is loopback on the port this process itself listens on - taken from
 * the accepting socket, not from the request - which keeps `npm run dev` usable without any
 * setting and cannot stand in for a public address.
 */
export function relyingParty(event: H3Event): { id: string; origin: string; name: string } {
  const configured = useRuntimeConfig().webauthnOrigin
  const origin = configured || `http://localhost:${localPort(event)}`
  return { id: new URL(origin).hostname, origin, name: 'My Expenses Insights' }
}

/**
 * The port this process serves, for the unpinned case alone. `PORT` comes first and the
 * accepting socket second: `npm run dev` runs Nitro behind a unix socket, which has no port
 * of its own, while the built server is started with `PORT=0` in the tests and only the socket
 * knows what the operating system then picked. 3000 is Nuxt's own development default.
 */
function localPort(event: H3Event): number {
  const fromEnvironment = Number(process.env.PORT)
  if (Number.isInteger(fromEnvironment) && fromEnvironment > 0) return fromEnvironment
  return event.node.req.socket.localPort ?? 3000
}
