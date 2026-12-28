import type { H3Event, SessionConfig } from 'h3'

const SESSION_NAME = 'mxi_session'
const SESSION_MAX_AGE_SECONDS = 8 * 60 * 60

export interface AppSession {
  /** Matches `AuthState.sessionVersion`; raising that signs out every existing session. */
  version: number
}

function sessionConfig(): SessionConfig {
  const { sessionPassword, sessionCookieSecure } = useRuntimeConfig()
  if (sessionPassword.length < 32) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Sign-in is disabled: NUXT_SESSION_PASSWORD must be at least 32 characters',
    })
  }
  return {
    name: SESSION_NAME,
    password: sessionPassword,
    maxAge: SESSION_MAX_AGE_SECONDS,
    sessionHeader: false,
    cookie: { httpOnly: true, secure: sessionCookieSecure, sameSite: 'strict', path: '/' },
  }
}

/** Reads the session without ever creating one, so a visitor is never given a cookie. */
export async function readAppSession(event: H3Event): Promise<AppSession | undefined> {
  if (!getCookie(event, SESSION_NAME)) return undefined

  const config = sessionConfig()
  const session = await getSession<Partial<AppSession>>(event, config)
  const auth = await readAuthState()
  if (!auth || session.data.version !== auth.sessionVersion) {
    await clearSession(event, config)
    return undefined
  }
  return { version: session.data.version }
}

export async function requireSession(event: H3Event): Promise<AppSession> {
  const session = await readAppSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Not signed in' })
  return session
}

export async function startSession(event: H3Event, version: number): Promise<void> {
  const config = sessionConfig()
  await clearSession(event, config)
  await updateSession<AppSession>(event, config, { version })
}

export async function endSession(event: H3Event): Promise<void> {
  await clearSession(event, sessionConfig())
}
