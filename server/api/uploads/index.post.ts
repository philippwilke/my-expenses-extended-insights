/** Takes one file per request as multipart form data. */
export default defineEventHandler(async (event) => {
  const parts = await readMultipartFormData(event)
  const file = parts?.find((part) => part.name === 'file' && part.filename)

  if (!file) throw createError({ statusCode: 400, statusMessage: 'No file in the request' })
  return storeUpload(file.data, file.filename ?? 'unbenannt.csv')
})
