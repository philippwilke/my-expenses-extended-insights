export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  return auth.passkeys.map(({ id, name, createdAt }) => ({ id, name, createdAt }))
})
