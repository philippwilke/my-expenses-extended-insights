const PUBLIC_ROUTES = ['/sign-in', '/setup']

/**
 * Keeps the pages in step with the server, which refuses the data anyway: an unknown visitor
 * lands on the sign-in page, and a signed-in one is sent on from it.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  const { status, refresh } = useAuth()
  const current = status.value ?? (await refresh())

  if (!current.setUp && current.setupOpen && to.path !== '/setup') {
    return navigateTo('/setup')
  }
  if (!current.signedIn && !PUBLIC_ROUTES.includes(to.path)) {
    return navigateTo('/sign-in')
  }
  if (current.signedIn && PUBLIC_ROUTES.includes(to.path)) {
    return navigateTo('/')
  }
})
