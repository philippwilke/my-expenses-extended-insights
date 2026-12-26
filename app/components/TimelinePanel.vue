<script setup lang="ts">
import type { ChartConfiguration } from 'chart.js'
import {
  netBefore, periodsFor, splitSeries, sumByPeriod, sumByPeriodAndCategory,
} from '#shared/analysis/timeline.js'
import { localeOf } from '#shared/i18n'
import { palette } from '~/utils/palette.js'
import type { Transaction } from '~/composables/useInsights'

const props = defineProps<{ transactions: Transaction[], categories: string[] }>()

const { t, format, money, targetCurrency } = useInsightsText()
const { language } = usePreferences()

const timeframe = ref('1y')
const mode = ref<'periodic' | 'cumulative'>('periodic')

const TIMEFRAMES = ['1m', '6m', '1y', '2y', '3y', '5y', '10y', 'max'] as const

const periods = computed(() => periodsFor(props.transactions, timeframe.value))

/** The chrome follows the tokens, so the axes stay legible in both themes. */
function axes(): ChartConfiguration['options'] {
  const chrome = palette.chrome()
  const currency = targetCurrency.value

  return {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: { ticks: { color: chrome.textSecondary }, grid: { display: false } },
      y: {
        ticks: {
          color: chrome.textSecondary,
          callback: (value) => new Intl.NumberFormat(localeOf(language.value), {
            style: 'currency', currency, maximumSignificantDigits: 3,
          }).format(Number(value)),
        },
        grid: {
          color: (ctx) => ctx.tick.value === 0 ? chrome.axis : chrome.grid,
          lineWidth: (ctx) => ctx.tick.value === 0 ? 2 : 1,
        },
      },
    },
    plugins: {
      tooltip: {
        mode: 'index',
        intersect: false,
        callbacks: { label: (ctx) => `${ctx.dataset.label}: ${money(ctx.parsed.y)}` },
      },
    },
  }
}

const categoryChart = computed<ChartConfiguration>(() => {
  const netByPeriod = sumByPeriodAndCategory(props.transactions, periods.value, timeframe.value)
  const { named, folded } = splitSeries(
    props.categories, netByPeriod, periods.value, palette.seriesCount)

  interface Series { label: string, colour: string, valueAt: (key: string) => number }

  const series: Series[] = named.map((category: string, index: number) => ({
    label: category,
    colour: palette.series(index),
    valueAt: (key: string) => netByPeriod.get(key)?.get(category) ?? 0,
  }))

  if (folded.length) {
    series.push({
      label: format('otherCategoriesCount', { count: folded.length }),
      colour: palette.other(),
      valueAt: (key: string) =>
        folded.reduce((sum: number, c: string) => sum + (netByPeriod.get(key)?.get(c) ?? 0), 0),
    })
  }

  return {
    type: 'line',
    data: {
      labels: periods.value.map((period) => period.label),
      datasets: series.map(({ label, colour, valueAt }) => {
        let running = 0
        return {
          label,
          data: periods.value.map((period) => {
            const value = valueAt(period.key)
            if (mode.value !== 'cumulative') return value
            running += value
            return running
          }),
          borderColor: colour,
          backgroundColor: `${colour}22`,
          tension: 0.3,
          fill: mode.value === 'cumulative',
          pointRadius: 3,
        }
      }),
    },
    options: {
      ...axes(),
      plugins: {
        ...axes()!.plugins,
        legend: {
          display: true,
          labels: { color: palette.chrome().textSecondary, usePointStyle: true, boxWidth: 8 },
        },
      },
    },
  }
})

const netChart = computed<ChartConfiguration>(() => {
  const byPeriod = sumByPeriod(props.transactions, periods.value, timeframe.value)
  let running = mode.value === 'cumulative'
    ? netBefore(props.transactions, periods.value[0])
    : 0

  return {
    type: 'line',
    data: {
      labels: periods.value.map((period) => period.label),
      datasets: [{
        label: t(mode.value === 'cumulative' ? 'cumulative' : 'netResult'),
        data: periods.value.map((period) => {
          const periodic = byPeriod.get(period.key) ?? 0
          if (mode.value !== 'cumulative') return periodic
          running += periodic
          return running
        }),
        borderColor: palette.accent(),
        backgroundColor: `${palette.accent()}22`,
        fill: true,
        tension: 0.1,
        pointRadius: 2,
      }],
    },
    options: axes(),
  }
})
</script>

<template>
  <div class="timeline">
    <div class="card filters-inline">
      <label class="field">
        <span class="stat-label">{{ t('timeRange') }}</span>
        <select id="timeframe-select" v-model="timeframe">
          <option v-for="option in TIMEFRAMES" :key="option" :value="option">
            {{ t(option === 'max' ? 'timeframeMax' : `timeframe${option}`) }}
          </option>
        </select>
      </label>

      <label class="field">
        <span class="stat-label">{{ t('timelineMode') }}</span>
        <select id="timeline-mode-select" v-model="mode">
          <option value="periodic">{{ t('periodic') }}</option>
          <option value="cumulative">{{ t('cumulative') }}</option>
        </select>
      </label>
    </div>

    <section class="card" aria-labelledby="tl-categories-title">
      <h3 id="tl-categories-title" class="card-title">{{ t('categoryTimelineTitle') }}</h3>
      <LineChart id="category-timeline-chart" :config="categoryChart" :label="t('categoryTimelineTitle')" />
    </section>

    <section class="card" aria-labelledby="tl-net-title">
      <h3 id="tl-net-title" class="card-title">{{ t('netTimelineTitle') }}</h3>
      <LineChart id="net-timeline-chart" :config="netChart" :label="t('netTimelineTitle')" />
    </section>
  </div>
</template>

<style scoped>
.timeline {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.filters-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
}
</style>
