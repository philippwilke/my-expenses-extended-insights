/** `/api/` itself is not a route either; the catch-all below it cannot match an empty path. */
export default defineEventHandler((event) => {
  throw createError({
    statusCode: 404,
    statusMessage: `No API route for ${getRequestURL(event).pathname}`,
  })
})
