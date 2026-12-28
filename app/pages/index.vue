<script setup lang="ts">
import type { StoredUpload, UploadSource } from '#shared/uploads'
import { FILES_TRANSLATIONS } from '#shared/i18n/files.js'

const { t, format, locale } = useI18n(FILES_TRANSLATIONS)

const { data: uploads, refresh } = await useFetch<StoredUpload[]>('/api/uploads')

/** Written out rather than keyed dynamically, so the i18n spec sees every key in use. */
const sourceLabels = computed<Record<UploadSource, string>>(() => ({
  'my-expenses': t('sourceMyExpenses'),
  paypay: t('sourcePaypay'),
  unknown: t('sourceUnknown'),
}))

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
      ?? t('saveFailed')
  } finally {
    busy.value = false
  }
}

async function remove(upload: StoredUpload) {
  if (!confirm(format('deleteConfirm', { label: upload.label }))) return
  await $fetch(`/api/uploads/${upload.id}`, { method: 'DELETE' })
  await refresh()
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(locale.value)
const formatSize = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} kB`
</script>

<template>
  <main>
    <h1>{{ t('pageTitle') }}</h1>

    <section class="card" aria-labelledby="files-title">
      <h2 id="files-title" class="card-title">{{ t('storedExports') }}</h2>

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
        <label for="file-input" class="accent-text">{{ t('chooseCsv') }}</label>
        <span class="form-hint">{{ t('orDropHere') }}</span>
      </div>

      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <p v-if="busy" class="form-hint">{{ t('saving') }}</p>

      <p v-if="!uploads?.length" class="empty-note">{{ t('noFilesStored') }}</p>

      <div v-else class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">{{ t('fileColumn') }}</th>
              <th scope="col">{{ t('sourceColumn') }}</th>
              <th scope="col" class="numeric">{{ t('rowsColumn') }}</th>
              <th scope="col">{{ t('periodColumn') }}</th>
              <th scope="col" class="numeric">{{ t('sizeColumn') }}</th>
              <th scope="col"><span class="visually-hidden">{{ t('actionsColumn') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="file in uploads" :key="file.id">
              <td>
                {{ file.label }}
                <div class="row-sub">{{ file.originalName }}</div>
              </td>
              <td>{{ sourceLabels[file.source] }}</td>
              <td class="numeric">{{ file.rows }}</td>
              <td>
                <template v-if="file.from">{{ formatDate(file.from) }} – {{ formatDate(file.to!) }}</template>
                <template v-else>–</template>
              </td>
              <td class="numeric">{{ formatSize(file.bytes) }}</td>
              <td class="numeric">
                <button type="button" class="button button-danger" @click="remove(file)">
                  {{ t('deleteLabel') }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </main>
</template>

<style scoped>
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
