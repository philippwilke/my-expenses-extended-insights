/** Abandons a replacement that was started and not finished. */
export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()
  await writeAuthState({ ...auth, pendingTotpSecret: undefined })
  return { ok: true }
})
