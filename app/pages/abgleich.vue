<script setup lang="ts">
import { DIFFER_TRANSLATIONS } from '#shared/i18n/differ.js'
import { TransactionProcessor } from '#shared/analysis/TransactionProcessor.js'
import { byDateDescending, matchTransactions, sumDelta } from '#shared/analysis/diff.js'

// Below this the app's balance and the statements' agree closely enough to call it even.
const BALANCE_TOLERANCE_YEN = 10

interface DiffItem { date: string, payee: string, amount: number, isIncome: boolean }
interface DiffResult { type: 'MATCH' | 'MISMATCH' | 'EXTRA' | 'MISSING', app?: DiffItem, stmt?: DiffItem & { amount: number } }

const { t, number } = useI18n(DIFFER_TRANSLATIONS)

const appSelection = ref<string[]>([])
const statementSelection = ref<string[]>([])
const error = ref('')
const running = ref(false)
const results = ref<DiffResult[] | null>(null)
const balances = ref<{ app: number, realCash: number, points: number } | null>(null)
const savings = ref<Record<string, number>>({})
const resolved = ref(new Set<string>())

const yen = (amount: number) => `${number(amount)} ¥`

const counts = computed(() => {
  const tally = { MISMATCH: 0, MISSING: 0, EXTRA: 0 }
  for (const result of results.value ?? []) {
    if (result.type in tally) tally[result.type as keyof typeof tally]++
  }
  return tally
})

const effectiveBalance = computed(() =>
  balances.value ? balances.value.realCash + balances.value.points : 0)

const isBalanced = computed(() =>
  balances.value !== null && Math.abs(effectiveBalance.value - balances.value.app) < BALANCE_TOLERANCE_YEN)

const savingsByMonth = computed(() =>
  Object.entries(savings.value).sort(([a], [b]) =>
    b.split('.').reverse().join('').localeCompare(a.split('.').reverse().join(''))))

const readUpload = (id: string) =>
  $fetch<{ content: string }>(`/api/uploads/${id}`).then((upload) => upload.content)

async function run() {
  if (!appSelection.value.length || !statementSelection.value.length) {
    error.value = t('missingFiles')
    return
  }
  running.value = true
  error.value = ''
  results.value = null

  try {
    const appItems: DiffItem[] = TransactionProcessor.normalizeApp(
      TransactionProcessor.parseCSV(await readUpload(appSelection.value[0]!)),
    )

    // Statements overlap at their edges, so identical bookings are counted once.
    const statements = new Map<string, DiffItem & { id: string, monthKey: string, pointsSaved: number }>()
    for (const id of statementSelection.value) {
      for (const item of TransactionProcessor.normalizeStatement(
        TransactionProcessor.parseCSV(await readUpload(id)))) {
        statements.set(`${item.id}|${item.amount}|${item.isIncome}`, item)
      }
    }

    if (!appItems.length && !statements.size) {
      error.value = t('noTransactions')
      return
    }

    const statementItems = [...statements.values()]
    const monthly: Record<string, number> = {}
    let points = 0
    for (const item of statementItems) {
      if (item.pointsSaved <= 0) continue
      points += item.pointsSaved
      monthly[item.monthKey] = (monthly[item.monthKey] ?? 0) + item.pointsSaved
    }

    savings.value = monthly
    balances.value = { app: sumDelta(appItems), realCash: sumDelta(statementItems), points }
    resolved.value = new Set()
    results.value = matchTransactions(appItems, statementItems).sort(byDateDescending)
  } catch (cause) {
    console.error('Diff failed:', cause)
    error.value = t('readError')
  } finally {
    running.value = false
  }
}

const keyOf = (result: DiffResult, index: number) =>
  `${result.type}-${index}-${(result.app ?? result.stmt)?.date}`

function toggleResolved(key: string) {
  const next = new Set(resolved.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  resolved.value = next
}

/** Jumps to the next row of a kind that has not been ticked off yet. */
function jumpTo(type: DiffResult['type']) {
  document.querySelector(`[data-diff="${type}"]:not(.is-resolved)`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

const STATUS_OF: Record<DiffResult['type'], string> = {
  MATCH: 'good', MISMATCH: 'warning', EXTRA: 'critical', MISSING: 'critical',
}
</script>

<template>
  <main class="differ">
    <header class="card">
      <h1>{{ t('title') }}</h1>
      <p class="form-hint">{{ t('subtitle') }}</p>

      <div class="sources">
        <UploadPicker
          v-model="appSelection"
          source="my-expenses"
          :label="t('appFileLabel')"
          empty-hint="Noch kein My-Expenses-Export gespeichert."
        />
        <UploadPicker
          v-model="statementSelection"
          source="paypay"
          multiple
          :label="t('stmtFileLabel')"
          empty-hint="Noch kein PayPay-Auszug gespeichert."
        />
      </div>

      <button type="button" class="accent-solid button run" :disabled="running" @click="run">
        {{ t('runBtn') }}
      </button>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </header>

    <div v-if="results" class="layout">
      <aside class="card summary">
        <h2 class="card-title">{{ t('overview') }}</h2>

        <dl class="balance">
          <div><dt>{{ t('theoreticalBalance') }}</dt><dd>{{ yen(balances!.realCash) }}</dd></div>
          <div class="is-points"><dt>{{ t('totalPoints') }}</dt><dd>+{{ yen(balances!.points) }}</dd></div>
          <div class="is-total">
            <dt>{{ t('realTotal') }}</dt>
            <dd :class="isBalanced ? 'is-balanced' : 'accent-text'">{{ yen(effectiveBalance) }}</dd>
          </div>
          <div><dt>{{ t('appBalance') }}</dt><dd>{{ yen(balances!.app) }}</dd></div>
        </dl>

        <h3 class="stat-label">{{ t('monthlySavings') }}</h3>
        <p v-if="!savingsByMonth.length" class="form-hint">{{ t('noData') }}</p>
        <dl v-else class="savings">
          <div v-for="[month, amount] in savingsByMonth" :key="month">
            <dt>{{ month }}</dt><dd>+{{ yen(amount) }}</dd>
          </div>
        </dl>

        <ul class="tallies">
          <li v-for="(type, key) in { MISMATCH: 'mismatches', MISSING: 'missingApp', EXTRA: 'onlyInApp' }" :key="key">
            <span class="stat-label">{{ t(type) }}</span>
            <strong>{{ counts[key as keyof typeof counts] }}</strong>
            <button type="button" class="button button-quiet" @click="jumpTo(key as DiffResult['type'])">
              {{ t('jump') }}
            </button>
          </li>
        </ul>
      </aside>

      <section class="results" aria-label="Abgleich">
        <article
          v-for="(result, index) in results"
          :key="keyOf(result, index)"
          class="diff-row"
          :class="[`is-${STATUS_OF[result.type]}`, { 'is-resolved': resolved.has(keyOf(result, index)) }]"
          :data-diff="result.type"
          @click="toggleResolved(keyOf(result, index))"
        >
          <div>
            <p class="diff-date">{{ (result.app ?? result.stmt)!.date }}</p>
            <p class="diff-payee">{{ (result.app ?? result.stmt)!.payee }}</p>
            <p v-if="result.type === 'EXTRA'" class="diff-note">{{ t('onlyInApp') }}</p>
            <p v-else-if="result.type === 'MISSING'" class="diff-note">{{ t('missingInApp') }}</p>
            <p v-else-if="result.type === 'MISMATCH'" class="diff-note">{{ t('amountDiffers') }}</p>
          </div>
          <div class="diff-amount">
            <p>{{ (result.app ?? result.stmt)!.isIncome ? '+' : '-' }}{{ yen((result.app ?? result.stmt)!.amount) }}</p>
            <p v-if="result.type === 'MISMATCH'" class="diff-note">
              {{ t('realAmount') }}: {{ yen(result.stmt!.amount) }}
            </p>
          </div>
        </article>
      </section>
    </div>
  </main>
</template>

<style scoped>
.sources {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  margin: 1.25rem 0;
}

.run {
  width: 100%;
}

.layout {
  display: grid;
  gap: 1.5rem;
  grid-template-columns: minmax(0, 1fr);
  margin-top: 1.5rem;
}

@media (min-width: 60rem) {
  .layout {
    grid-template-columns: 20rem minmax(0, 1fr);
    align-items: start;
  }

  .summary {
    position: sticky;
    top: 1.5rem;
  }
}

.balance,
.savings {
  margin: 0 0 1.25rem;
}

.balance div,
.savings div {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.3rem 0;
}

.balance dt,
.savings dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.balance dd,
.savings dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}

.balance .is-points dd,
.savings dd {
  color: var(--status-good);
  font-weight: 600;
}

.balance .is-total {
  border-top: 1px solid var(--border-hairline);
  margin-top: 0.3rem;
  padding-top: 0.6rem;
}

.balance .is-total dd {
  font-size: 1.125rem;
  font-weight: 700;
}

.balance .is-balanced {
  color: var(--status-good);
}

.tallies {
  list-style: none;
  margin: 1.25rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.tallies li {
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-control);
}

.tallies strong {
  font-size: 1.25rem;
  font-variant-numeric: tabular-nums;
}

.results {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

/*
 * The state of a row is carried by its own label as well as its colour, so it survives a
 * colour-blind reader, greyscale print and forced-colours mode.
 */
.diff-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.9rem 1.1rem;
  background: var(--surface-card);
  border: 1px solid var(--border-hairline);
  border-left: 6px solid var(--status-good);
  border-radius: var(--radius-card);
  cursor: pointer;
  transition: opacity 0.2s, filter 0.2s;
}

.diff-row.is-warning {
  border-left-color: var(--status-warning);
}

.diff-row.is-critical {
  border-left-color: var(--status-critical);
}

.diff-row.is-resolved {
  opacity: 0.35;
  filter: grayscale(1);
}

.diff-date {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.diff-payee {
  margin: 0.1rem 0 0;
  font-weight: 600;
}

.diff-note {
  margin: 0.15rem 0 0;
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.diff-amount {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.diff-amount p:first-child {
  margin: 0;
  font-weight: 700;
}
</style>
