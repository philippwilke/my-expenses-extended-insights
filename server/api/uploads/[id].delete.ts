export default defineEventHandler(async (event) => {
  await deleteUpload(getRouterParam(event, 'id') ?? '')
  return { ok: true }
})
