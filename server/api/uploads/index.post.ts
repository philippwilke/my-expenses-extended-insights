/**
 * Takes one file per request as multipart form data. The announced length is checked first:
 * reading the body is what buffers it in memory, so an oversized request has to be turned
 * away before that, not after.
 */
export default defineEventHandler(async (event) => {
  const announced = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (announced > MAX_UPLOAD_BYTES * 2) {
    throw createError({ statusCode: 413, statusMessage: 'Files must be smaller than 10 MB' })
  }

  const parts = await readMultipartFormData(event)
  const file = parts?.find((part) => part.name === 'file' && part.filename)

  if (!file) throw createError({ statusCode: 400, statusMessage: 'No file in the request' })
  return storeUpload(file.data, file.filename ?? 'unbenannt.csv')
})
