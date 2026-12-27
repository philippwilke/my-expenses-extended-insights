<script setup lang="ts">
import { startAuthentication } from '@simplewebauthn/browser'
import { ACCOUNT_TRANSLATIONS } from '#shared/i18n/account.js'

const { t } = useI18n(ACCOUNT_TRANSLATIONS)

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
      await navigateTo(`/account?used=${result.recoveryCodesLeft}`)
      return
    }
    await navigateTo('/')
  } catch (cause) {
    error.value = messageOf(cause, t('signInFailed'))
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
    error.value = messageOf(cause, t('passkeyUnusable'))
  } finally {
    busy.value = false
  }
}

</script>

<template>
  <main class="sign-in">
    <h1>{{ t('signInTitle') }}</h1>

    <form class="card stack" @submit.prevent="signIn">
      <label class="field">
        <span class="stat-label">{{ t('password') }}</span>
        <input v-model="password" type="password" autocomplete="current-password" required>
      </label>

      <label v-if="!useRecovery" class="field">
        <span class="stat-label">{{ t('authenticatorCode') }}</span>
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
        <span class="stat-label">{{ t('recoveryCodeLabel') }}</span>
        <input
          id="recovery-code"
          v-model="recoveryCode"
          autocomplete="off"
          spellcheck="false"
          placeholder="XXXXX-XXXXX"
          maxlength="13"
          required
        >
        <span class="form-hint">{{ t('recoveryCodeHint') }}</span>
      </label>

      <button type="submit" class="accent-solid button" :disabled="busy">{{ t('signIn') }}</button>

      <button
        id="toggle-recovery"
        type="button"
        class="button button-quiet"
        @click="useRecovery = !useRecovery"
      >
        {{ useRecovery ? t('useAuthenticatorInstead') : t('authenticatorMissing') }}
      </button>

      <button
        v-if="status?.hasPasskeys"
        id="passkey-sign-in"
        type="button"
        class="button button-quiet"
        :disabled="busy"
        @click="signInWithPasskey"
      >
        {{ t('signInWithPasskey') }}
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
