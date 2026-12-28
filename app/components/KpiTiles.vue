<script setup lang="ts">
import { BreakdownService } from '#shared/analysis/BreakdownService.js'
import type { Transaction } from '~/composables/useInsights'

const props = defineProps<{ transactions: Transaction[], previous: Transaction[] }>()

const { t, format, money, percent } = useInsightsText()

/**
 * A delta is coloured by whether the change is good for that measure, not by its sign:
 * spending less is an improvement even though the number fell.
 */
const TILES = [
  { key: 'income', label: 'incomeTitle', moreIsGood: true },
  { key: 'expense', label: 'expenseTitle', moreIsGood: false },
  { key: 'net', label: 'netTitle', moreIsGood: true },
] as const

const totals = computed(() => BreakdownService.totals(props.transactions) as Record<string, number>)
const before = computed(() => BreakdownService.totals(props.previous) as Record<string, number>)

/**
 * Whether a tile's own measure rests on an approximated conversion, so the marker sits on the
 * figure it qualifies instead of on all of them. The list behind it is in the notice above.
 */
function approximate(key: string) {
  return props.transactions.some((row) => row.rateApproximate
    && (key === 'net' || (row as { type?: string }).type === (key === 'income' ? 'income' : 'expense')))
}

const savingsRate = computed(() =>
  totals.value.income! > 0 ? totals.value.net! / totals.value.income! : null)

function delta(key: string, moreIsGood: boolean) {
  const previous = before.value[key]
  if (!previous) return null

  const change = totals.value[key]! - previous
  const better = moreIsGood ? change > 0 : change < 0
  return {
    direction: change === 0 ? 'flat' : better ? 'up' : 'down',
    text: `${change > 0 ? '+' : '−'}${money(Math.abs(change))} ${t('vsPrevious')}`,
  }
}
</script>

<template>
  <div class="kpi-row">
    <div v-for="tile in TILES" :key="tile.key" class="card stat-tile">
      <span class="stat-label">{{ t(tile.label) }}</span>
      <span class="stat-value">
        {{ money(totals[tile.key]!) }}
        <abbr
          v-if="approximate(tile.key)"
          class="rate-approximate"
          :title="t('rateApproximateSum')"
        >≈</abbr>
      </span>
      <span class="stat-delta" :data-direction="delta(tile.key, tile.moreIsGood)?.direction">
        {{ delta(tile.key, tile.moreIsGood)?.text }}
      </span>
    </div>

    <div class="card stat-tile">
      <span class="stat-label">{{ t('savingsRate') }}</span>
      <span class="stat-value">
        {{ savingsRate === null ? '–' : percent(savingsRate) }}
        <abbr
          v-if="savingsRate !== null && approximate('net')"
          class="rate-approximate"
          :title="t('rateApproximateSum')"
        >≈</abbr>
      </span>
      <span class="card-note">
        {{ savingsRate === null ? '' : format('savingsRateNote', { net: money(totals.net!) }) }}
      </span>
    </div>
  </div>
</template>
