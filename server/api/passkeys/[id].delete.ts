export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  const id = getRouterParam(event, 'id')

  const remaining = auth.passkeys.filter((passkey) => passkey.id !== id)
  if (remaining.length === auth.passkeys.length) {
    throw createError({ statusCode: 404, statusMessage: 'No such passkey' })
  }

  await writeAuthState({ ...auth, passkeys: remaining })
  return { ok: true }
})
