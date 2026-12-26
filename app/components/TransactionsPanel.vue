<script setup lang="ts">
import { localeOf } from '#shared/i18n'
import type { Transaction } from '~/composables/useInsights'

const props = defineProps<{ transactions: Transaction[] }>()

type Column = 'date' | 'category' | 'amount'

const COMPARATORS: Record<Column, (a: Transaction, b: Transaction) => number> = {
  date: (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
  category: (a, b) => a.category.localeCompare(b.category)
    || (a.subcategory ?? '').localeCompare(b.subcategory ?? ''),
  amount: (a, b) => (a.displayAmount ?? 0) - (b.displayAmount ?? 0),
}

const { t, format, money } = useInsightsText()
const { language } = usePreferences()

const search = ref('')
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

const rows = computed(() => {
  const sign = sort.value.direction === 'ascending' ? 1 : -1
  return [...matching.value].sort((a, b) => COMPARATORS[sort.value.column](a, b) * sign)
})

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
          {{ format('transactionCount', { count: rows.length }) }}
        </span>
        <input
          id="transaction-search"
          v-model="search"
          type="search"
          :placeholder="t('search')"
          :aria-label="t('search')"
        >
      </div>
    </div>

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
        <tr v-if="!rows.length">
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
            <abbr v-if="row.rateMissing" class="rate-missing" :title="t('rateMissingRow')">!</abbr>
          </td>
          <td class="numeric row-sub">{{ asBooked(row) }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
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
