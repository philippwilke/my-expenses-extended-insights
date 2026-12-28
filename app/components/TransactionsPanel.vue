<script setup lang="ts">
import { localeOf } from '#shared/i18n'
import type { Transaction } from '~/composables/useInsights'

const props = defineProps<{ transactions: Transaction[] }>()

type Column = 'date' | 'category' | 'amount'

/**
 * A real export runs to thousands of rows. Rendering them all costs a second and fills the
 * document with tens of thousands of elements, so the table hands out one page at a time.
 */
const PAGE_SIZE = 100

/** One value per row, computed once, rather than parsing a date inside every comparison. */
const sortKeyOf = (row: Transaction, column: Column): string | number => {
  if (column === 'amount') return row.displayAmount ?? 0
  if (column === 'category') return `${row.category}\u0000${row.subcategory ?? ''}`
  return new Date(row.date).getTime()
}

const { t, format, money } = useInsightsText()
const { language } = usePreferences()

const search = ref('')
const page = ref(1)
const sort = ref<{ column: Column, direction: 'ascending' | 'descending' }>({
  column: 'date', direction: 'descending',
})

function sortBy(column: Column) {
  sort.value = sort.value.column === column
    ? { column, direction: sort.value.direction === 'ascending' ? 'descending' : 'ascending' }
    : { column, direction: column === 'date' ? 'descending' : 'ascending' }
}

/** Matches the search against what the row actually shows. */
const matching = computed(() => {
  const term = search.value.trim().toLowerCase()
  if (!term) return props.transactions
  return props.transactions.filter((row) =>
    (row.description ?? '').toLowerCase().includes(term)
    || row.category.toLowerCase().includes(term)
    || (row.subcategory ?? '').toLowerCase().includes(term))
})

const sorted = computed(() => {
  const sign = sort.value.direction === 'ascending' ? 1 : -1
  const column = sort.value.column

  const keyed = matching.value.map((row) => ({ row, key: sortKeyOf(row, column) }))
  keyed.sort((a, b) => {
    const order = typeof a.key === 'number'
      ? (a.key as number) - (b.key as number)
      : String(a.key).localeCompare(String(b.key))
    return order * sign
  })
  return keyed.map((entry) => entry.row)
})

const pageCount = computed(() => Math.max(1, Math.ceil(sorted.value.length / PAGE_SIZE)))
const rows = computed(() =>
  sorted.value.slice((page.value - 1) * PAGE_SIZE, page.value * PAGE_SIZE))

const firstShown = computed(() => (page.value - 1) * PAGE_SIZE + 1)
const lastShown = computed(() => Math.min(page.value * PAGE_SIZE, sorted.value.length))

// Any change to what is listed starts again at the top, where the first rows are.
watch([search, sort, () => props.transactions], () => { page.value = 1 })

const asDate = (iso: string) => new Date(iso).toLocaleDateString(localeOf(language.value))

/** The amount as booked, which differs from the displayed one after conversion. */
const asBooked = (row: Transaction) =>
  `${new Intl.NumberFormat(localeOf(language.value), { minimumFractionDigits: 2 })
    .format(row.amount ?? 0)} ${row.currency ?? ''}`.trim()

const sortState = (column: Column) =>
  sort.value.column === column ? sort.value.direction : undefined
</script>

<template>
  <section class="card" aria-labelledby="tx-title">
    <div class="panel-head">
      <h3 id="tx-title" class="card-title">{{ t('viewTransactions') }}</h3>
      <div class="tools">
        <span id="tx-count" class="form-hint">
          {{ format('transactionCount', { count: sorted.length }) }}
        </span>
        <input
          id="transaction-search"
          v-model="search"
          type="search"
          :placeholder="t('search')"
          aria-keyshortcuts="/"
          :title="t('searchShortcut')"
          :aria-label="t('search')"
        >
      </div>
    </div>

    <div class="table-scroll">
      <table id="tx-table" class="data-table">
        <thead>
          <tr>
            <th scope="col" :aria-sort="sortState('date')">
              <button type="button" class="tx-sort" data-sort="date" @click="sortBy('date')">
                {{ t('date') }}
              </button>
            </th>
            <th scope="col" :aria-sort="sortState('category')">
              <button type="button" class="tx-sort" data-sort="category" @click="sortBy('category')">
                {{ t('category') }}
              </button>
            </th>
            <th scope="col">{{ t('description') }}</th>
            <th scope="col" class="numeric" :aria-sort="sortState('amount')">
              <button type="button" class="tx-sort" data-sort="amount" @click="sortBy('amount')">
                {{ t('amount') }}
              </button>
            </th>
            <th scope="col" class="numeric">{{ t('originalAmount') }}</th>
          </tr>
        </thead>
        <tbody id="transactions-table-body">
          <tr v-if="!sorted.length">
            <td colspan="5"><p class="empty-note">{{ t('noTransactionsForFilter') }}</p></td>
          </tr>
          <tr v-for="(row, index) in rows" v-else :key="`${row.date}-${index}`">
            <td>{{ asDate(row.date) }}</td>
            <td>
              {{ row.category }}
              <div v-if="row.subcategory" class="row-sub">{{ row.subcategory }}</div>
            </td>
            <td>{{ row.description || '–' }}</td>
            <td
              class="numeric"
              :class="(row as { type?: string }).type === 'income' ? 'amount-income' : 'amount-expense'"
            >
              {{ (row as { type?: string }).type === 'income' ? '+' : '−' }}{{ money(row.displayAmount ?? 0) }}
              <abbr
                v-if="row.rateApproximate"
                class="rate-approximate"
                :title="format('rateApproximateRow', {
                  rateDate: asDate(row.rateDate ?? row.date),
                  days: row.rateDistanceDays ?? 0,
                })"
              >≈</abbr>
            </td>
            <td class="numeric row-sub">{{ asBooked(row) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <nav v-if="pageCount > 1" id="tx-pages" class="pager" :aria-label="t('viewTransactions')">
      <button type="button" class="button button-quiet" :disabled="page === 1" @click="page -= 1">
        {{ t('previousPage') }}
      </button>
      <span class="form-hint">
        {{ format('pageRange', { from: firstShown, to: lastShown, total: sorted.length }) }}
      </span>
      <button
        type="button"
        class="button button-quiet"
        :disabled="page === pageCount"
        @click="page += 1"
      >
        {{ t('nextPage') }}
      </button>
    </nav>
  </section>
</template>

<style scoped>
.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
  margin-top: 1rem;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
  margin-bottom: 1rem;
}

.tools {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.tools input {
  padding: 0.45rem 0.6rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.875rem;
}
</style>
