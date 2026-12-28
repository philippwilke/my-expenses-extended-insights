/**
 * An API path that matches no route must say so. Without this it falls through to the page
 * renderer and answers 200 with the application's HTML, which looks like success to anything
 * calling the API.
 */
export default defineEventHandler((event) => {
  throw createError({
    statusCode: 404,
    statusMessage: `No API route for ${getRequestURL(event).pathname}`,
  })
})
