<script setup lang="ts">
import { palette } from '~/utils/palette.js'
import type { Transaction } from '~/composables/useInsights'

const props = defineProps<{
  transactions: Transaction[]
  previous: Transaction[]
  hasComparablePeriod: boolean
}>()

const MOVERS_SHOWN = 6

const { t, money } = useInsightsText()

const expensesByCategory = (items: Transaction[]) => {
  const totals = new Map<string, number>()
  for (const item of items) {
    if ((item as { type?: string }).type !== 'expense') continue
    totals.set(item.category, (totals.get(item.category) ?? 0) + (item.displayAmount ?? 0))
  }
  return totals
}

/** Categories whose spending moved most against the previous period. */
const movers = computed(() => {
  if (!props.hasComparablePeriod) return null

  const now = expensesByCategory(props.transactions)
  const before = expensesByCategory(props.previous)

  return [...new Set([...now.keys(), ...before.keys()])]
    .map((category) => ({ category, change: (now.get(category) ?? 0) - (before.get(category) ?? 0) }))
    .filter((mover) => mover.change !== 0)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, MOVERS_SHOWN)
})

const widest = computed(() => Math.max(...(movers.value ?? []).map((m) => Math.abs(m.change)), 1))

const summary = computed(() => {
  const rows = new Map<string, { income: number, expense: number }>()
  for (const item of props.transactions) {
    const row = rows.get(item.category) ?? { income: 0, expense: 0 }
    if ((item as { type?: string }).type === 'income') row.income += item.displayAmount ?? 0
    else row.expense += item.displayAmount ?? 0
    rows.set(item.category, row)
  }
  return [...rows.entries()].sort((a, b) => b[1].expense - a[1].expense)
})
</script>

<template>
  <div class="dashboard">
    <KpiTiles :transactions="transactions" :previous="previous" />

    <div class="panels">
      <section class="card" aria-labelledby="dash-movers-title">
        <h3 id="dash-movers-title" class="card-title">{{ t('topMoversTitle') }}</h3>

        <p v-if="movers === null" class="empty-note">{{ t('topMoversNeedsPeriod') }}</p>
        <p v-else-if="!movers.length" class="empty-note">{{ t('noChanges') }}</p>
        <div v-else id="dash-movers" class="meter-list">
          <div v-for="mover in movers" :key="mover.category" class="meter-row">
            <span class="meter-name"><span>{{ mover.category }}</span></span>
            <span class="meter-track">
              <span
                class="meter-fill"
                :style="{
                  width: `${(Math.abs(mover.change) / widest) * 100}%`,
                  background: mover.change > 0 ? palette.critical() : palette.good(),
                }"
              />
            </span>
            <span class="meter-figures">
              <span class="stat-delta" :data-direction="mover.change > 0 ? 'down' : 'up'">
                {{ mover.change > 0 ? '+' : '−' }}{{ money(Math.abs(mover.change)) }}
              </span>
            </span>
          </div>
        </div>
      </section>

      <section class="card" aria-labelledby="dash-summary-title">
        <h3 id="dash-summary-title" class="card-title">{{ t('tableTitle') }}</h3>

        <p v-if="!summary.length" class="empty-note">{{ t('noCategoryData') }}</p>
        <div v-else class="table-scroll">
          <table id="dash-summary" class="data-table">
            <thead>
              <tr>
                <th scope="col">{{ t('category') }}</th>
                <th scope="col" class="numeric">{{ t('income') }}</th>
                <th scope="col" class="numeric">{{ t('expenses') }}</th>
                <th scope="col" class="numeric">{{ t('net') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="[category, row] in summary" :key="category">
                <td>{{ category }}</td>
                <td class="numeric">{{ row.income > 0 ? money(row.income) : '–' }}</td>
                <td class="numeric">{{ row.expense > 0 ? money(row.expense) : '–' }}</td>
                <td class="numeric">{{ money(row.income - row.expense) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.dashboard {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.panels {
  display: grid;
  gap: 1.5rem;
  grid-template-columns: minmax(0, 1fr);
}

@media (min-width: 64rem) {
  .panels {
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: start;
  }
}
</style>
