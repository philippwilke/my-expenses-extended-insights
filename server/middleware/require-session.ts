/**
 * Everything is behind the sign-in. Only the health check, the auth endpoints themselves and
 * the sign-in page are reachable without a session, so an unauthenticated request can never
 * reach an uploaded statement.
 */
const PUBLIC_API = ['/api/health', '/api/auth/']

export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname
  if (!path.startsWith('/api/')) return
  if (PUBLIC_API.some((prefix) => path === prefix || path.startsWith(prefix))) return

  await requireSession(event)
})
