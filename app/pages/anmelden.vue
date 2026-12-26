<script setup lang="ts">
import { startAuthentication } from '@simplewebauthn/browser'

const { status, refresh } = useAuth()
const password = ref('')
const code = ref('')
const recoveryCode = ref('')
const useRecovery = ref(false)
const error = ref('')
const busy = ref(false)

async function signIn() {
  busy.value = true
  error.value = ''
  try {
    const result = await $fetch<{ usedRecoveryCode: boolean, recoveryCodesLeft: number }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: useRecovery.value
          ? { password: password.value, recoveryCode: recoveryCode.value }
          : { password: password.value, code: code.value },
      },
    )
    await refresh()
    // A spent code is gone; say how many are left before the page changes under them.
    if (result.usedRecoveryCode) {
      await navigateTo(`/konto?verbraucht=${result.recoveryCodesLeft}`)
      return
    }
    await navigateTo('/')
  } catch (cause) {
    error.value = messageOf(cause, 'Anmeldung fehlgeschlagen.')
  } finally {
    busy.value = false
  }
}

async function signInWithPasskey() {
  busy.value = true
  error.value = ''
  try {
    const { options, challengeId } = await $fetch<{ options: object; challengeId: string }>(
      '/api/auth/passkey-options',
      { method: 'POST' },
    )
    const response = await startAuthentication({ optionsJSON: options as never })
    await $fetch('/api/auth/passkey-login', { method: 'POST', body: { challengeId, response } })
    await refresh()
    await navigateTo('/')
  } catch (cause) {
    error.value = messageOf(cause, 'Der Passkey konnte nicht verwendet werden.')
  } finally {
    busy.value = false
  }
}

</script>

<template>
  <main class="sign-in">
    <h1>Anmelden</h1>

    <form class="card stack" @submit.prevent="signIn">
      <label class="field">
        <span class="stat-label">Passwort</span>
        <input v-model="password" type="password" autocomplete="current-password" required>
      </label>

      <label v-if="!useRecovery" class="field">
        <span class="stat-label">Code aus der Authenticator-App</span>
        <input
          v-model="code"
          inputmode="numeric"
          autocomplete="one-time-code"
          pattern="[0-9]{6}"
          maxlength="6"
          required
        >
      </label>

      <label v-else class="field">
        <span class="stat-label">Wiederherstellungscode</span>
        <input
          id="recovery-code"
          v-model="recoveryCode"
          autocomplete="off"
          spellcheck="false"
          placeholder="XXXXX-XXXXX"
          maxlength="13"
          required
        >
        <span class="form-hint">Wird dabei verbraucht und lässt sich nicht erneut verwenden.</span>
      </label>

      <button type="submit" class="accent-solid button" :disabled="busy">Anmelden</button>

      <button
        id="toggle-recovery"
        type="button"
        class="button button-quiet"
        @click="useRecovery = !useRecovery"
      >
        {{ useRecovery ? 'Doch mit der Authenticator-App' : 'Authenticator nicht zur Hand?' }}
      </button>

      <button
        v-if="status?.hasPasskeys"
        type="button"
        class="button button-quiet"
        :disabled="busy"
        @click="signInWithPasskey"
      >
        Mit Passkey anmelden
      </button>

      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </form>
  </main>
</template>

<style scoped>
.sign-in {
  max-width: 24rem;
  margin: 4rem auto;
}
</style>
