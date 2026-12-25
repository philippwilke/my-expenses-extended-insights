<script setup lang="ts">
const { refresh } = useAuth()

const step = ref<'password' | 'authenticator'>('password')
const token = ref('')
const password = ref('')
const code = ref('')
const secret = ref('')
const otpauthUri = ref('')
const error = ref('')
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
    await $fetch('/api/auth/setup-confirm', { method: 'POST', body: { code: code.value } })
    await refresh()
    await navigateTo('/')
  } catch (cause) {
    error.value = messageOf(cause, 'Der Code stimmt nicht.')
  } finally {
    busy.value = false
  }
}

function messageOf(cause: unknown, fallback: string) {
  return (cause as { data?: { statusMessage?: string } }).data?.statusMessage ?? fallback
}
</script>

<template>
  <main class="setup">
    <h1>Konto einrichten</h1>

    <form v-if="step === 'password'" class="card stack" @submit.prevent="start">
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
.setup {
  max-width: 28rem;
  margin: 4rem auto;
}
</style>
