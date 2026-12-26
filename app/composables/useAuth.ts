interface AuthStatus {
  setUp: boolean
  signedIn: boolean
  hasPasskeys: boolean
  setupOpen: boolean
}

/** One shared view of who is signed in, so pages and the layout agree. */
export function useAuth() {
  const status = useState<AuthStatus | null>('auth-status', () => null)

  async function refresh() {
    status.value = await $fetch<AuthStatus>('/api/auth/status')
    return status.value
  }

  async function signOut() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    await refresh()
    await navigateTo('/anmelden')
  }

  return { status, refresh, signOut }
}
