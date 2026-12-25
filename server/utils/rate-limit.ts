interface Attempt {
  count: number
  firstAt: number
  blockedUntil?: number
}

const attempts = new Map<string, Attempt>()

const WINDOW_MS = 15 * 60 * 1000
const BLOCK_MS = 15 * 60 * 1000

/**
 * Slows guessing down without locking anyone out for good: after `limit` failures inside the
 * window the key waits, and a success clears it.
 */
export function checkRateLimit(key: string, limit: number): void {
  const entry = attempts.get(key)
  if (!entry) return

  if (entry.blockedUntil && entry.blockedUntil > Date.now()) {
    const seconds = Math.ceil((entry.blockedUntil - Date.now()) / 1000)
    throw createError({
      statusCode: 429,
      statusMessage: `Too many attempts, try again in ${seconds} seconds`,
    })
  }
  if (entry.blockedUntil || entry.firstAt + WINDOW_MS < Date.now()) {
    attempts.delete(key)
    return
  }
  if (entry.count >= limit) {
    entry.blockedUntil = Date.now() + BLOCK_MS
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts, try again later' })
  }
}

export function recordFailure(key: string): void {
  const entry = attempts.get(key)
  if (!entry || entry.firstAt + WINDOW_MS < Date.now()) {
    attempts.set(key, { count: 1, firstAt: Date.now() })
    return
  }
  entry.count += 1
}

export function clearRateLimit(key: string): void {
  attempts.delete(key)
}
