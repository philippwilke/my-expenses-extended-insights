<script setup lang="ts">
import { ACCOUNT_TRANSLATIONS } from '#shared/i18n/account.js'

const { refresh } = useAuth()
const { t } = useI18n(ACCOUNT_TRANSLATIONS)

const step = ref<'password' | 'authenticator'>('password')
const token = ref('')
const password = ref('')
const code = ref('')
const secret = ref('')
const otpauthUri = ref('')
const error = ref('')
const issued = ref<string[]>([])
const busy = ref(false)

async function start() {
  busy.value = true
  error.value = ''
  try {
    const result = await $fetch<{ otpauthUri: string; secret: string }>('/api/auth/setup', {
      method: 'POST',
      body: { token: token.value, password: password.value },
    })
    secret.value = result.secret
    otpauthUri.value = result.otpauthUri
    step.value = 'authenticator'
  } catch (cause) {
    error.value = messageOf(cause, t('setupFailed'))
  } finally {
    busy.value = false
  }
}

async function confirm() {
  busy.value = true
  error.value = ''
  try {
    const { recoveryCodes } = await $fetch<{ recoveryCodes: string[] }>(
      // The token goes along: the route hands out a session, so it checks the token too.
      '/api/auth/setup-confirm',
      { method: 'POST', body: { token: token.value, code: code.value } },
    )
    await refresh()
    // The codes exist in readable form only in this answer, so the account waits behind them.
    issued.value = recoveryCodes
  } catch (cause) {
    error.value = messageOf(cause, t('codeWrong'))
  } finally {
    busy.value = false
  }
}

</script>

<template>
  <main class="setup">
    <h1>{{ t('setupTitle') }}</h1>

    <!-- The codes are readable only here, so the account waits behind them being noted. -->
    <section v-if="issued.length" id="setup-codes" class="card stack">
      <h2 class="card-title">{{ t('recoveryCodesTitle') }}</h2>
      <p class="form-hint">{{ t('setupCodesHint') }}</p>
      <ol class="code-sheet">
        <li v-for="recoveryCode in issued" :key="recoveryCode">{{ recoveryCode }}</li>
      </ol>
      <button
        id="codes-noted"
        type="button"
        class="accent-solid button"
        @click="navigateTo('/')"
      >
        {{ t('codesNoted') }}
      </button>
    </section>

    <form v-else-if="step === 'password'" class="card stack" @submit.prevent="start">
      <p class="form-hint">{{ t('setupIntro') }}</p>

      <label class="field">
        <span class="stat-label">{{ t('setupToken') }}</span>
        <input v-model="token" type="password" required>
      </label>

      <label class="field">
        <span class="stat-label">{{ t('passwordAtLeast12') }}</span>
        <input v-model="password" type="password" autocomplete="new-password" minlength="12" required>
      </label>

      <button type="submit" class="accent-solid button" :disabled="busy">{{ t('continueLabel') }}</button>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </form>

    <form v-else class="card stack" @submit.prevent="confirm">
      <p class="form-hint">{{ t('authenticatorIntro') }}</p>

      <p class="secret-code">{{ secret }}</p>
      <p class="form-hint">
        <a :href="otpauthUri">{{ t('openInApp') }}</a>
      </p>

      <label class="field">
        <span class="stat-label">{{ t('appCode') }}</span>
        <input v-model="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
      </label>

      <button type="submit" class="accent-solid button" :disabled="busy">{{ t('confirmLabel') }}</button>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </form>
  </main>
</template>

<style scoped>
.code-sheet {
  display: grid;
  gap: 0.35rem 1.5rem;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  margin: 0;
  padding-left: 1.5rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0.05em;
}

.setup {
  max-width: 28rem;
  margin: 4rem auto;
}
</style>
