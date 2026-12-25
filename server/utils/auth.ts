import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { Secret, TOTP } from 'otpauth'

/** The single account's credentials, kept beside the uploads in the data directory. */
export interface AuthState {
  passwordHash: string
  totp: { secret: string; confirmed: boolean; lastUsedStep?: number }
  passkeys: StoredPasskey[]
  /** Raising this signs out every existing session. */
  sessionVersion: number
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
