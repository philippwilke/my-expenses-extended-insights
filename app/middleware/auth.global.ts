const PUBLIC_ROUTES = ['/anmelden', '/einrichten']

/**
 * Keeps the pages in step with the server, which refuses the data anyway: an unknown visitor
 * lands on the sign-in page, and a signed-in one is sent on from it.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const { status, refresh } = useAuth()
  const current = status.value ?? (await refresh())

  if (!current.setUp && current.setupOpen && to.path !== '/einrichten') {
    return navigateTo('/einrichten')
  }
  if (!current.signedIn && !PUBLIC_ROUTES.includes(to.path)) {
    return navigateTo('/anmelden')
  }
  if (current.signedIn && PUBLIC_ROUTES.includes(to.path)) {
    return navigateTo('/')
  }
})
