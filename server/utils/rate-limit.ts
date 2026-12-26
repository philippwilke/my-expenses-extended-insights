interface Attempt {
  count: number
  firstAt: number
  blockedUntil?: number
}

const WINDOW_MS = 15 * 60 * 1000
const BLOCK_MS = 15 * 60 * 1000

const limitsPath = () => dataPath('rate-limits.json')

/**
 * Kept on disk rather than in the process: a restart used to clear every block, which is
 * exactly what someone being slowed down would try next, and Passenger may run more than one
 * process, each of which would otherwise count on its own.
 *
 * Read and written per call. Two requests landing in the same millisecond can lose one
 * failure that way, which costs an attacker nothing worth having and keeps the file honest
 * across processes.
 */
async function readLimits(): Promise<Map<string, Attempt>> {
  const stored = await readJsonFile<Record<string, Attempt>>(limitsPath())
  return new Map(Object.entries(stored ?? {}))
}

/** Entries that can no longer block anyone are dropped, so the file does not grow forever. */
async function writeLimits(limits: Map<string, Attempt>): Promise<void> {
  const now = Date.now()
  const live = [...limits].filter(([, entry]) =>
    (entry.blockedUntil ?? 0) > now || entry.firstAt + WINDOW_MS > now)
  await writeJsonFile(limitsPath(), Object.fromEntries(live))
}

/**
 * Slows guessing down without locking anyone out for good: after `limit` failures inside the
 * window the key waits, and a success clears it.
 */
export async function checkRateLimit(key: string, limit: number): Promise<void> {
  const limits = await readLimits()
  const entry = limits.get(key)
  if (!entry) return

  if (entry.blockedUntil && entry.blockedUntil > Date.now()) {
    const seconds = Math.ceil((entry.blockedUntil - Date.now()) / 1000)
    throw createError({
      statusCode: 429,
      statusMessage: `Too many attempts, try again in ${seconds} seconds`,
    })
  }
  if (entry.blockedUntil || entry.firstAt + WINDOW_MS < Date.now()) {
    limits.delete(key)
    await writeLimits(limits)
    return
  }
  if (entry.count >= limit) {
    entry.blockedUntil = Date.now() + BLOCK_MS
    await writeLimits(limits)
    throw createError({ statusCode: 429, statusMessage: 'Too many attempts, try again later' })
  }
}

export async function recordFailure(key: string): Promise<void> {
  const limits = await readLimits()
  const entry = limits.get(key)

  if (!entry || entry.firstAt + WINDOW_MS < Date.now()) {
    limits.set(key, { count: 1, firstAt: Date.now() })
  } else {
    entry.count += 1
  }
  await writeLimits(limits)
}

export async function clearRateLimit(key: string): Promise<void> {
  const limits = await readLimits()
  if (!limits.delete(key)) return
  await writeLimits(limits)
}
