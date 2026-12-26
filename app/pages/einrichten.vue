<script setup lang="ts">
const { refresh } = useAuth()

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
    error.value = messageOf(cause, 'Die Einrichtung konnte nicht gestartet werden.')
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
    error.value = messageOf(cause, 'Der Code stimmt nicht.')
  } finally {
    busy.value = false
  }
}

</script>

<template>
  <main class="setup">
    <h1>Konto einrichten</h1>

    <!-- The codes are readable only here, so the account waits behind them being noted. -->
    <section v-if="issued.length" id="setup-codes" class="card stack">
      <h2 class="card-title">Wiederherstellungscodes</h2>
      <p class="form-hint">
        Jetzt notieren oder ausdrucken: Jeder Code meldet einmal an, falls die
        Authenticator-App einmal nicht zur Hand ist. Sie lassen sich später nicht erneut
        anzeigen — nur durch neue ersetzen.
      </p>
      <ol class="code-sheet">
        <li v-for="recoveryCode in issued" :key="recoveryCode">{{ recoveryCode }}</li>
      </ol>
      <button
        id="codes-noted"
        type="button"
        class="accent-solid button"
        @click="navigateTo('/')"
      >
        Notiert, weiter zur Anwendung
      </button>
    </section>

    <form v-else-if="step === 'password'" class="card stack" @submit.prevent="start">
      <p class="form-hint">
        Einmalig: das Einrichtungs-Token aus den Stage-Einstellungen und ein Passwort.
      </p>

      <label class="field">
        <span class="stat-label">Einrichtungs-Token</span>
        <input v-model="token" type="password" required>
      </label>

      <label class="field">
        <span class="stat-label">Passwort, mindestens 12 Zeichen</span>
        <input v-model="password" type="password" autocomplete="new-password" minlength="12" required>
      </label>

      <button type="submit" class="accent-solid button" :disabled="busy">Weiter</button>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </form>

    <form v-else class="card stack" @submit.prevent="confirm">
      <p class="form-hint">
        Diesen Schlüssel in einer Authenticator-App hinterlegen und den angezeigten Code
        eingeben. Erst damit wird das Konto nutzbar.
      </p>

      <p class="secret-code">{{ secret }}</p>
      <p class="form-hint">
        <a :href="otpauthUri">Direkt in der App öffnen</a>
      </p>

      <label class="field">
        <span class="stat-label">Code aus der App</span>
        <input v-model="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required>
      </label>

      <button type="submit" class="accent-solid button" :disabled="busy">Bestätigen</button>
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
