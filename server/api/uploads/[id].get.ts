/** The stored content, so a tool can work from it without the file being to hand. */
export default defineEventHandler(async (event) => {
  const { meta, content } = await readUpload(getRouterParam(event, 'id') ?? '')
  return { ...meta, content }
})
