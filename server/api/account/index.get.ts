/** What the account page shows: the second factor's state and the passkeys, never a secret. */
export default defineEventHandler(async (event) => {
  await requireSession(event)
  const auth = await requireAuthState()

  return {
    recoveryCodesRemaining: unusedRecoveryCodes(auth).length,
    recoveryCodesIssued: (auth.recoveryCodes ?? []).length,
    totpPending: Boolean(auth.pendingTotpSecret),
    passkeys: auth.passkeys.map(({ id, name, createdAt }) => ({ id, name, createdAt })),
  }
})
