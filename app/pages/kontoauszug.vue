<script setup lang="ts">
import { STATEMENT_TRANSLATIONS } from '#shared/i18n/statement-parser.js'
import { countTransactions, parseStatementText, UnsupportedFormatError } from '#shared/parsers/detect.js'
import { coveringRange, formatToInputDate, parseGermanDate } from '#shared/parsers/format.js'
import { textFromItems } from '#shared/parsers/pdf-text.js'

interface Entry {
  type: 'transaction' | 'balance'
  amount: number
  currency: string
  description?: string
  descriptionKey?: string
  bookingDate?: string
  transactionDate?: string
  extraInfo?: string
  originalIndex: number
}

interface Statement {
  bankName: string
  iban: string
  dateRange: { from: string, to: string } | null
  items: Entry[]
}

const { t, currency: asCurrency } = useI18n(STATEMENT_TRANSLATIONS)

const statement = ref<Statement | null>(null)
const error = ref('')
const loading = ref(false)
const dragging = ref(false)
const from = ref('')
const to = ref('')
const ticked = ref(new Set<number>())

/** Loaded on demand: the PDF reader is far larger than the rest of the page. */
async function readPdf(file: File) {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default

  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const pages: string[] = []
  for (let number = 1; number <= pdf.numPages; number++) {
    const content = await (await pdf.getPage(number)).getTextContent()
    pages.push(textFromItems(content.items.filter((item) => 'str' in item)))
  }
  return pages.join('\n')
}

async function handle(file: File | undefined) {
  if (!file) return

  const name = file.name.toLowerCase()
  const isPdf = name.endsWith('.pdf')
  if (!isPdf && !name.endsWith('.csv')) {
    error.value = t('errorFileType')
    return
  }

  error.value = ''
  loading.value = true
  try {
    const parsed = parseStatementText(isPdf ? await readPdf(file) : await file.text(), { isPdf })
    if (countTransactions(parsed) === 0) {
      error.value = t('errorNoTransactions')
      return
    }
    statement.value = parsed as Statement
    ticked.value = new Set()
    const span = coveringRange(parsed.items, parsed.dateRange)
    from.value = span ? formatToInputDate(span.from) : ''
    to.value = span ? formatToInputDate(span.to) : ''
  } catch (cause) {
    console.error('Error processing file:', cause)
    error.value = t(cause instanceof UnsupportedFormatError ? cause.translationKey : 'errorProcessPDF')
  } finally {
    loading.value = false
  }
}

const visible = computed(() => {
  const entries = statement.value?.items ?? []
  const after = from.value ? new Date(`${from.value}T00:00:00`) : null
  const before = to.value ? new Date(`${to.value}T23:59:59`) : null

  return entries
    .filter((entry) => {
      if (entry.type === 'balance') return true
      const day = parseGermanDate(entry.transactionDate || entry.bookingDate)
      if (!day) return true
      return (!after || day >= after) && (!before || day <= before)
    })
    .sort((a, b) => {
      if (a.type === 'balance' || b.type === 'balance') return 0
      const dayA = parseGermanDate(a.transactionDate || a.bookingDate)
      const dayB = parseGermanDate(b.transactionDate || b.bookingDate)
      // A date the parser could not read keeps its place rather than throwing the order out.
      if (!dayA || !dayB) return a.originalIndex - b.originalIndex
      if (dayA < dayB) return 1
      if (dayA > dayB) return -1
      return a.originalIndex - b.originalIndex
    })
})

/** The date heading is printed once per day, so a long statement stays readable. */
function startsNewDay(entry: Entry, index: number) {
  if (entry.type !== 'transaction') return null
  const day = entry.transactionDate || entry.bookingDate
  for (let earlier = index - 1; earlier >= 0; earlier--) {
    const other = visible.value[earlier]!
    if (other.type !== 'transaction') continue
    return (other.transactionDate || other.bookingDate) === day ? null : day
  }
  return day
}

function toggle(index: number) {
  const next = new Set(ticked.value)
  if (next.has(index)) next.delete(index)
  else next.add(index)
  ticked.value = next
}

function reset() {
  statement.value = null
  error.value = ''
  from.value = ''
  to.value = ''
}
</script>

<template>
  <main>
    <h1>{{ t('mainTitle') }}</h1>

    <section
      v-if="!statement"
      class="card dropzone"
      :class="{ 'is-dragging': dragging }"
      @dragover.prevent="dragging = true"
      @dragleave.prevent="dragging = false"
      @drop.prevent="dragging = false; handle($event.dataTransfer?.files[0])"
    >
      <input
        id="statement-input"
        type="file"
        accept=".pdf,.csv"
        hidden
        @change="handle(($event.target as HTMLInputElement).files?.[0])"
      >
      <label for="statement-input" class="accent-text">{{ t('uploadTitle') }}</label>
      <span class="form-hint">{{ t('uploadSubtitle') }}</span>
      <p v-if="loading" class="form-hint">{{ t('loadingMessage') }}</p>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </section>

    <template v-else>
      <header class="card statement-head">
        <div>
          <p class="bank-name">{{ statement.bankName }}</p>
          <p class="form-hint">{{ statement.iban }}</p>
          <p v-if="statement.dateRange" class="form-hint">
            {{ t('statementPeriod') }} {{ statement.dateRange.from }} – {{ statement.dateRange.to }}
          </p>
        </div>
        <button type="button" class="button button-quiet" @click="reset">{{ t('resetButton') }}</button>
      </header>

      <div class="card filters">
        <label class="field">
          <span class="stat-label">{{ t('filterFrom') }}</span>
          <input v-model="from" type="date">
        </label>
        <label class="field">
          <span class="stat-label">{{ t('filterTo') }}</span>
          <input v-model="to" type="date">
        </label>
      </div>

      <ol class="entries">
        <template v-for="(entry, index) in visible" :key="index">
          <li v-if="startsNewDay(entry, index)" class="day-heading" role="presentation">
            {{ startsNewDay(entry, index) }}
          </li>
          <li
            v-if="entry.type === 'transaction'"
            class="entry"
            :class="{ 'is-ticked': ticked.has(index) }"
            @click="toggle(index)"
          >
            <div class="entry-text">
              <p class="entry-description" :title="entry.description">{{ entry.description }}</p>
              <p v-if="entry.bookingDate !== entry.transactionDate" class="form-hint">
                {{ t('bookedOn') }} {{ entry.bookingDate }}
              </p>
              <p v-if="entry.extraInfo" class="form-hint">{{ entry.extraInfo }}</p>
            </div>
            <p class="entry-amount" :class="entry.amount < 0 ? 'is-out' : 'is-in'">
              <span v-if="entry.amount > 0">+</span>{{ asCurrency(entry.amount, entry.currency) }}
            </p>
          </li>
          <li v-else class="balance-entry">
            <span>{{ entry.descriptionKey ? t(entry.descriptionKey) : entry.description }}</span>
            <span>{{ asCurrency(entry.amount, entry.currency) }}</span>
          </li>
        </template>
      </ol>
    </template>
  </main>
</template>

<style scoped>
.dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  padding: 3rem 1.5rem;
  border: 2px dashed var(--border-strong);
  text-align: center;
}

.dropzone label {
  cursor: pointer;
  font-size: 1.05rem;
  font-weight: 600;
}

.dropzone.is-dragging {
  border-color: var(--accent);
  background: var(--accent-wash);
}

.statement-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.bank-name {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  margin-top: 1rem;
}
</style>
