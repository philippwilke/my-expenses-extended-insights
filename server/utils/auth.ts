import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { Secret, TOTP } from 'otpauth'

/** The single account's credentials, kept beside the uploads in the data directory. */
export interface AuthState {
  passwordHash: string
  totp: { secret: string; confirmed: boolean; lastUsedStep?: number }
  passkeys: StoredPasskey[]
  /** Raising this signs out every existing session. */
  sessionVersion: number
  /** Absent on accounts set up before recovery codes existed. */
  recoveryCodes?: RecoveryCode[]
  /** A second factor being replaced, not yet confirmed with a code from it. */
  pendingTotpSecret?: string
}

export interface RecoveryCode {
  hash: string
  usedAt?: string
}

export interface StoredPasskey {
  id: string
  publicKey: string
  counter: number
  transports?: string[]
  name: string
  createdAt: string
}

export const MIN_PASSWORD_LENGTH = 12
const TOTP_ISSUER = 'My Expenses Insights'
const TOTP_PERIOD_SECONDS = 30

/** A window of one step each way absorbs clock drift without widening the guess space much. */
const TOTP_WINDOW = 1

/** Tuned to take roughly 100 ms, slow enough to make guessing expensive. */
const SCRYPT_PARAMETERS = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const
const KEY_LENGTH = 64

const authPath = () => dataPath('auth.json')

export function readAuthState(): Promise<AuthState | undefined> {
  return readJsonFile<AuthState>(authPath())
}

export function writeAuthState(state: AuthState): Promise<void> {
  return writeJsonFile(authPath(), state)
}

/** The account exists only once the second factor has been confirmed. */
export async function requireAuthState(): Promise<AuthState> {
  const state = await readAuthState()
  if (!state?.totp.confirmed) {
    throw createError({ statusCode: 409, statusMessage: 'The account has not been set up yet' })
  }
  return state
}

export async function isSetUp(): Promise<boolean> {
  return Boolean((await readAuthState())?.totp.confirmed)
}

function deriveKey(password: string, salt: Buffer, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, KEY_LENGTH, options, (error, key) =>
      error ? reject(error) : resolve(key),
    )
  })
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await deriveKey(password, salt, SCRYPT_PARAMETERS)
  const { N, r, p } = SCRYPT_PARAMETERS
  return ['scrypt', N, r, p, salt.toString('base64url'), key.toString('base64url')].join('$')
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, key] = stored.split('$')
  if (scheme !== 'scrypt' || !n || !r || !p || !salt || !key) return false

  const expected = Buffer.from(key, 'base64url')
  const actual = await deriveKey(password, Buffer.from(salt, 'base64url'), {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: SCRYPT_PARAMETERS.maxmem,
  })
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

/**
 * Letters and digits that cannot be confused for one another when read off paper: no I, L, O
 * or U, so a handwritten code still resolves to exactly one string.
 */
const RECOVERY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const RECOVERY_CODE_COUNT = 10
const RECOVERY_GROUP_LENGTH = 5

/**
 * Recovery codes are random enough that guessing one online is hopeless, so a fast digest is
 * the right store: a slow hash would have to be run once per stored code on every attempt.
 */
const digestRecoveryCode = (code: string) =>
  createHash('sha256').update(normaliseRecoveryCode(code)).digest('hex')

export const normaliseRecoveryCode = (code: string) =>
  code.toUpperCase().replace(/[^0-9A-Z]/g, '')

function randomRecoveryCode(): string {
  const pick = () => Array.from({ length: RECOVERY_GROUP_LENGTH },
    () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]).join('')
  return `${pick()}-${pick()}`
}

/** Returns the codes in the clear once; only their digests are kept. */
export function createRecoveryCodes(): { codes: string[]; stored: RecoveryCode[] } {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, randomRecoveryCode)
  return { codes, stored: codes.map((code) => ({ hash: digestRecoveryCode(code) })) }
}

export const unusedRecoveryCodes = (state: AuthState) =>
  (state.recoveryCodes ?? []).filter((entry) => !entry.usedAt)

/**
 * Spends a recovery code if it matches an unused one. Every candidate is compared, and in
 * constant time, so neither the answer's timing nor its shape says which code was close.
 */
export function spendRecoveryCode(state: AuthState, candidate: string): boolean {
  const offered = Buffer.from(digestRecoveryCode(candidate), 'hex')
  if (offered.length !== 32) return false

  let matched: RecoveryCode | undefined
  for (const entry of state.recoveryCodes ?? []) {
    const stored = Buffer.from(entry.hash, 'hex')
    const same = stored.length === offered.length && timingSafeEqual(stored, offered)
    if (same && !entry.usedAt) matched = entry
  }

  if (!matched) return false
  matched.usedAt = new Date().toISOString()
  return true
}

export function createTotpSecret(): string {
  return new Secret({ size: 20 }).base32
}

function totp(secret: string): TOTP {
  return new TOTP({
    issuer: TOTP_ISSUER,
    label: 'Konto',
    algorithm: 'SHA1',
    digits: 6,
    period: TOTP_PERIOD_SECONDS,
    secret: Secret.fromBase32(secret),
  })
}

export function totpUri(secret: string): string {
  return totp(secret).toString()
}

/**
 * Checks a code and reports which step it belonged to. The caller stores that step so the
 * same code cannot be replayed within its validity window.
 */
export function verifyTotp(
  secret: string,
  code: string,
  lastUsedStep: number | undefined,
): { valid: boolean; step?: number } {
  const digits = code.replace(/\D/g, '')
  if (digits.length !== 6) return { valid: false }

  const delta = totp(secret).validate({ token: digits, window: TOTP_WINDOW })
  if (delta === null) return { valid: false }

  const step = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS) + delta
  if (lastUsedStep !== undefined && step <= lastUsedStep) return { valid: false }
  return { valid: true, step }
}

/**
 * Compares an offered secret against the expected one without the time taken revealing how
 * many leading characters matched. Both sides are digested first, so values of differing
 * length stay comparable - timingSafeEqual itself rejects those outright, and guarding it
 * with a length check would leak the length.
 */
export function secretsMatch(offered: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest()
  return timingSafeEqual(digest(offered), digest(expected))
}
