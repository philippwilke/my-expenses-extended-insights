<script setup lang="ts">
import { startRegistration } from '@simplewebauthn/browser'
import { ACCOUNT_TRANSLATIONS } from '#shared/i18n/account.js'

interface AccountState {
  recoveryCodesRemaining: number
  recoveryCodesIssued: number
  totpPending: boolean
  passkeys: { id: string, name: string, createdAt: string }[]
}

const { t, format, locale } = useI18n(ACCOUNT_TRANSLATIONS)
const route = useRoute()

const { data: account, refresh } = await useFetch<AccountState>('/api/account')

const busy = ref('')
const error = ref('')
const done = ref('')

/** Codes and secrets are shown once, in the answer that created them, and never fetched again. */
const freshCodes = ref<string[]>([])
const pendingSecret = ref<{ secret: string, uri: string } | null>(null)

const passkeyName = ref('')
const currentPassword = ref('')
const newPassword = ref('')
const passwordCode = ref('')
const recoveryPassword = ref('')
const recoveryTotp = ref('')
const totpPassword = ref('')
const totpCode = ref('')

const spentOnSignIn = computed(() => route.query.used)

async function run(what: string, action: () => Promise<void>) {
  busy.value = what
  error.value = ''
  done.value = ''
  try {
    await action()
    await refresh()
  } catch (cause) {
    error.value = messageOf(cause, t('actionFailed'))
  } finally {
    busy.value = ''
  }
}

const addPasskey = () => run('passkey', async () => {
  const { options, challengeId } = await $fetch<{ options: object, challengeId: string }>(
    '/api/passkeys/options', { method: 'POST' })
  const response = await startRegistration({ optionsJSON: options as never })
  await $fetch('/api/passkeys', {
    method: 'POST',
    body: { challengeId, name: passkeyName.value.trim() || 'Passkey', response },
  })
  passkeyName.value = ''
  done.value = t('passkeyAdded')
})

const removePasskey = (id: string) => run(`passkey-${id}`, async () => {
  await $fetch(`/api/passkeys/${id}`, { method: 'DELETE' })
  done.value = t('passkeyRemoved')
})

const changePassword = () => run('password', async () => {
  await $fetch('/api/account/password', {
    method: 'POST',
    body: {
      currentPassword: currentPassword.value,
      newPassword: newPassword.value,
      code: passwordCode.value,
    },
  })
  currentPassword.value = ''
  newPassword.value = ''
  passwordCode.value = ''
  done.value = t('passwordChanged')
})

const issueRecoveryCodes = () => run('recovery', async () => {
  const result = await $fetch<{ codes: string[] }>('/api/account/recovery-codes', {
    method: 'POST',
    body: { password: recoveryPassword.value, code: recoveryTotp.value },
  })
  recoveryPassword.value = ''
  recoveryTotp.value = ''
  freshCodes.value = result.codes
})

const startTotpReplacement = () => run('totp', async () => {
  pendingSecret.value = await $fetch<{ secret: string, uri: string }>('/api/account/totp', {
    method: 'POST',
    body: { password: totpPassword.value },
  })
  totpPassword.value = ''
})

const confirmTotpReplacement = () => run('totp-confirm', async () => {
  await $fetch('/api/account/totp-confirm', { method: 'POST', body: { code: totpCode.value } })
  totpCode.value = ''
  pendingSecret.value = null
  done.value = t('authenticatorReplaced')
})

const abortTotpReplacement = () => run('totp-abort', async () => {
  await $fetch('/api/account/totp', { method: 'DELETE' })
  pendingSecret.value = null
})

const asDate = (iso: string) => new Date(iso).toLocaleDateString(locale.value)

function copyCodes() {
  navigator.clipboard?.writeText(freshCodes.value.join('\n'))
  done.value = t('copied')
}
</script>

<template>
  <main class="account">
    <h1>{{ t('accountTitle') }}</h1>

    <p v-if="spentOnSignIn !== undefined" id="recovery-spent" class="card warning-note" role="status">
      {{ format('recoverySpent', { left: String(spentOnSignIn) }) }}
    </p>

    <p v-if="done" class="card done-note" role="status">{{ done }}</p>
    <p v-if="error" class="card form-error" role="alert">{{ error }}</p>

    <!-- The codes exist in readable form only in this answer; nothing can show them again. -->
    <section v-if="freshCodes.length" id="fresh-codes" class="card" aria-labelledby="codes-title">
      <h2 id="codes-title" class="card-title">{{ t('freshCodesTitle') }}</h2>
      <p class="form-hint">{{ t('freshCodesHint') }}</p>
      <ol class="code-sheet">
        <li v-for="recoveryCode in freshCodes" :key="recoveryCode">{{ recoveryCode }}</li>
      </ol>
      <div class="actions">
        <button type="button" class="button button-quiet" @click="copyCodes">{{ t('copy') }}</button>
        <button type="button" class="accent-solid button" @click="freshCodes = []">
          {{ t('codesNotedHide') }}
        </button>
      </div>
    </section>

    <section class="card" aria-labelledby="passkeys-title">
      <h2 id="passkeys-title" class="card-title">{{ t('passkeysTitle') }}</h2>
      <p class="form-hint">{{ t('passkeysHint') }}</p>

      <p v-if="!account?.passkeys.length" class="empty-note">{{ t('noPasskeys') }}</p>
      <div v-else class="table-scroll">
        <table id="passkey-table" class="data-table">
          <thead>
            <tr>
              <th scope="col">{{ t('nameColumn') }}</th>
              <th scope="col">{{ t('addedOnColumn') }}</th>
              <th scope="col"><span class="visually-hidden">{{ t('remove') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="passkey in account.passkeys" :key="passkey.id">
              <td>{{ passkey.name }}</td>
              <td>{{ asDate(passkey.createdAt) }}</td>
              <td class="numeric">
                <button
                  type="button"
                  class="button button-quiet"
                  :data-remove-passkey="passkey.id"
                  :disabled="busy === `passkey-${passkey.id}`"
                  @click="removePasskey(passkey.id)"
                >
                  {{ t('remove') }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <form class="inline-form" @submit.prevent="addPasskey">
        <label class="field">
          <span class="stat-label">{{ t('deviceName') }}</span>
          <input
            id="passkey-name"
            v-model="passkeyName"
            :placeholder="t('devicePlaceholder')"
            maxlength="60"
          >
        </label>
        <button id="add-passkey" type="submit" class="accent-solid button" :disabled="busy === 'passkey'">
          {{ t('addPasskey') }}
        </button>
      </form>
    </section>

    <section class="card" aria-labelledby="password-title">
      <h2 id="password-title" class="card-title">{{ t('changePasswordTitle') }}</h2>
      <form class="stack" @submit.prevent="changePassword">
        <label class="field">
          <span class="stat-label">{{ t('currentPassword') }}</span>
          <input v-model="currentPassword" type="password" autocomplete="current-password" required>
        </label>
        <label class="field">
          <span class="stat-label">{{ t('newPassword') }}</span>
          <input
            id="new-password"
            v-model="newPassword"
            type="password"
            autocomplete="new-password"
            minlength="12"
            required
          >
        </label>
        <label class="field">
          <span class="stat-label">{{ t('authenticatorCode') }}</span>
          <input v-model="passwordCode" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
        </label>
        <button
          id="change-password"
          type="submit"
          class="accent-solid button"
          :disabled="busy === 'password'"
        >
          {{ t('changePasswordTitle') }}
        </button>
        <p class="form-hint">{{ t('changePasswordHint') }}</p>
      </form>
    </section>

    <section class="card" aria-labelledby="recovery-title">
      <h2 id="recovery-title" class="card-title">{{ t('recoveryCodesTitle') }}</h2>
      <p id="recovery-count" class="form-hint">
        {{ format('recoveryCodesLeft', {
          left: account?.recoveryCodesRemaining ?? 0,
          issued: account?.recoveryCodesIssued ?? 0,
        }) }}
      </p>
      <form class="stack" @submit.prevent="issueRecoveryCodes">
        <label class="field">
          <span class="stat-label">{{ t('password') }}</span>
          <input v-model="recoveryPassword" type="password" autocomplete="current-password" required>
        </label>
        <label class="field">
          <span class="stat-label">{{ t('authenticatorCode') }}</span>
          <input v-model="recoveryTotp" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
        </label>
        <button id="issue-codes" type="submit" class="accent-solid button" :disabled="busy === 'recovery'">
          {{ t('issueCodes') }}
        </button>
        <p class="form-hint">{{ t('issueCodesHint') }}</p>
      </form>
    </section>

    <section class="card" aria-labelledby="totp-title">
      <h2 id="totp-title" class="card-title">{{ t('replaceAuthenticatorTitle') }}</h2>

      <template v-if="!pendingSecret && !account?.totpPending">
        <p class="form-hint">{{ t('replaceAuthenticatorHint') }}</p>
        <form class="stack" @submit.prevent="startTotpReplacement">
          <label class="field">
            <span class="stat-label">{{ t('password') }}</span>
            <input v-model="totpPassword" type="password" autocomplete="current-password" required>
          </label>
          <button id="start-totp" type="submit" class="accent-solid button" :disabled="busy === 'totp'">
            {{ t('showNewSecret') }}
          </button>
        </form>
      </template>

      <template v-else>
        <p v-if="pendingSecret" class="form-hint">{{ t('pendingSecretHint') }}</p>
        <p v-else class="form-hint">{{ t('pendingUnconfirmedHint') }}</p>

        <code v-if="pendingSecret" class="secret-code">{{ pendingSecret.secret }}</code>

        <form v-if="pendingSecret" class="stack" @submit.prevent="confirmTotpReplacement">
          <label class="field">
            <span class="stat-label">{{ t('newAppCode') }}</span>
            <input
              id="totp-confirm-code"
              v-model="totpCode"
              inputmode="numeric"
              pattern="[0-9]{6}"
              maxlength="6"
              required
            >
          </label>
          <button
            id="confirm-totp"
            type="submit"
            class="accent-solid button"
            :disabled="busy === 'totp-confirm'"
          >
            {{ t('confirmReplacement') }}
          </button>
        </form>

        <button id="abort-totp" type="button" class="button button-quiet" @click="abortTotpReplacement">
          {{ t('abortReplacement') }}
        </button>
      </template>
    </section>
  </main>
</template>

<style scoped>
.account {
  max-width: 44rem;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.stack {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
}

.inline-form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem;
  margin-top: 1rem;
}

.code-sheet {
  display: grid;
  gap: 0.35rem 1.5rem;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  margin: 0.75rem 0;
  padding-left: 1.5rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 1rem;
  letter-spacing: 0.05em;
}

.actions {
  display: flex;
  gap: 0.5rem;
}

.done-note {
  border-left: 4px solid var(--status-good);
}

.warning-note {
  border-left: 4px solid var(--status-warning);
}
</style>
