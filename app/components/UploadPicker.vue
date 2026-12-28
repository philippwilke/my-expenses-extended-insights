<script setup lang="ts">
import type { StoredUpload, UploadSource } from '#shared/uploads'
import { FILES_TRANSLATIONS } from '#shared/i18n/files.js'

const props = defineProps<{
  source: UploadSource
  multiple?: boolean
  label: string
  emptyHint: string
}>()

const selected = defineModel<string[]>({ default: () => [] })

const { t, format } = useI18n(FILES_TRANSLATIONS)

const { data: uploads, refresh } = await useFetch<StoredUpload[]>('/api/uploads')
const matching = computed(() => (uploads.value ?? []).filter((u) => u.source === props.source))

const error = ref('')
const busy = ref(false)

async function upload(files: FileList | null | undefined) {
  if (!files?.length) return
  busy.value = true
  error.value = ''
  try {
    const stored: string[] = []
    for (const file of Array.from(files)) {
      const body = new FormData()
      body.append('file', file)
      const result = await $fetch<StoredUpload>('/api/uploads', { method: 'POST', body })
      stored.push(result.id)
    }
    await refresh()
    // A freshly uploaded file is what the person just reached for, so it is selected.
    selected.value = props.multiple ? [...new Set([...selected.value, ...stored])] : stored.slice(-1)
  } catch (cause) {
    error.value = (cause as { data?: { statusMessage?: string } }).data?.statusMessage
      ?? t('saveFailed')
  } finally {
    busy.value = false
  }
}

function toggle(id: string) {
  if (!props.multiple) {
    selected.value = selected.value[0] === id ? [] : [id]
    return
  }
  selected.value = selected.value.includes(id)
    ? selected.value.filter((other) => other !== id)
    : [...selected.value, id]
}

const inputId = useId()
</script>

<template>
  <fieldset class="picker">
    <legend class="stat-label">{{ label }}</legend>

    <p v-if="!matching.length" class="form-hint">{{ emptyHint }}</p>

    <ul v-else class="picker-list">
      <li v-for="file in matching" :key="file.id">
        <label class="picker-row" :class="{ 'is-selected': selected.includes(file.id) }">
          <input
            :type="multiple ? 'checkbox' : 'radio'"
            :checked="selected.includes(file.id)"
            @change="toggle(file.id)"
          >
          <span class="picker-label">{{ file.label }}</span>
          <span class="picker-meta">{{ format('rowCount', { count: file.rows }) }}</span>
        </label>
      </li>
    </ul>

    <input
      :id="inputId"
      type="file"
      accept=".csv"
      :multiple="multiple"
      hidden
      @change="upload(($event.target as HTMLInputElement).files)"
    >
    <label :for="inputId" class="accent-text picker-add">{{ t('addAnotherCsv') }}</label>

    <p v-if="busy" class="form-hint">{{ t('saving') }}</p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </fieldset>
</template>
