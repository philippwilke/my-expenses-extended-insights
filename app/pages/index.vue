<script setup lang="ts">
import type { StoredUpload } from '#shared/uploads'
import { UPLOAD_SOURCE_LABELS } from '#shared/uploads'

const { signOut } = useAuth()
const { data: uploads, refresh } = await useFetch<StoredUpload[]>('/api/uploads')

const error = ref('')
const busy = ref(false)
const dragging = ref(false)

async function upload(files: FileList | null | undefined) {
  if (!files?.length) return
  busy.value = true
  error.value = ''
  try {
    for (const file of Array.from(files)) {
      const body = new FormData()
      body.append('file', file)
      await $fetch('/api/uploads', { method: 'POST', body })
    }
    await refresh()
  } catch (cause) {
    error.value = (cause as { data?: { statusMessage?: string } }).data?.statusMessage
      ?? 'Die Datei konnte nicht gespeichert werden.'
  } finally {
    busy.value = false
  }
}

async function remove(upload: StoredUpload) {
  if (!confirm(`"${upload.label}" endgültig löschen?`)) return
  await $fetch(`/api/uploads/${upload.id}`, { method: 'DELETE' })
  await refresh()
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString('de-DE')
const formatSize = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} kB`
</script>

<template>
  <main>
    <header class="head">
      <h1>My Expenses – Erweiterte Einblicke</h1>
      <button type="button" class="button button-quiet" @click="signOut">Abmelden</button>
    </header>

    <section class="card" aria-labelledby="files-title">
      <h2 id="files-title" class="card-title">Gespeicherte Exporte</h2>

      <div
        class="dropzone"
        :class="{ 'is-dragging': dragging }"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="dragging = false; upload($event.dataTransfer?.files)"
      >
        <input
          id="file-input"
          type="file"
          accept=".csv"
          multiple
          hidden
          @change="upload(($event.target as HTMLInputElement).files)"
        >
        <label for="file-input" class="accent-text">CSV auswählen</label>
        <span class="form-hint">oder hierher ziehen</span>
      </div>

      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <p v-if="busy" class="form-hint">Wird gespeichert …</p>

      <p v-if="!uploads?.length" class="empty-note">
        Noch keine Datei gespeichert. Danach stehen die Zahlen bereit, auch ohne den Export
        zur Hand zu haben.
      </p>

      <table v-else class="data-table">
        <thead>
          <tr>
            <th scope="col">Datei</th>
            <th scope="col">Quelle</th>
            <th scope="col" class="numeric">Zeilen</th>
            <th scope="col">Zeitraum</th>
            <th scope="col" class="numeric">Größe</th>
            <th scope="col"><span class="visually-hidden">Aktionen</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="upload in uploads" :key="upload.id">
            <td>
              {{ upload.label }}
              <div class="row-sub">{{ upload.originalName }}</div>
            </td>
            <td>{{ UPLOAD_SOURCE_LABELS[upload.source] }}</td>
            <td class="numeric">{{ upload.rows }}</td>
            <td>
              <template v-if="upload.from">{{ formatDate(upload.from) }} – {{ formatDate(upload.to!) }}</template>
              <template v-else>–</template>
            </td>
            <td class="numeric">{{ formatSize(upload.bytes) }}</td>
            <td class="numeric">
              <button type="button" class="button button-danger" @click="remove(upload)">
                Löschen
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </main>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.dropzone {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 1.5rem;
  margin-bottom: 1rem;
  border: 2px dashed var(--border-strong);
  border-radius: var(--radius-control);
}

.dropzone label {
  cursor: pointer;
  font-weight: 600;
}
</style>
