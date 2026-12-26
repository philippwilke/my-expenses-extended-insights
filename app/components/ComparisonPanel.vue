<script setup lang="ts">
import type { ChartConfiguration } from 'chart.js'
import { aggregateByYear, categoriesByDeviation, sharesForYear } from '#shared/analysis/comparison.js'
import { localeOf } from '#shared/i18n'
import { palette } from '~/utils/palette.js'
import type { Transaction } from '~/composables/useInsights'

const props = defineProps<{ transactions: Transaction[], years: string[] }>()

const TOP_CATEGORY_COUNT = 10
const MIN_YEARS_FOR_DEVIATION = 2

const { t, money } = useInsightsText()
const { language } = usePreferences()

const selected = ref<string[]>([])
const shape = ref<'bar' | 'shares'>('bar')
const measure = ref<'net' | 'income'>('net')

// A year that leaves the export is dropped from the selection rather than compared as empty.
watch(() => props.years, (available) => {
  selected.value = selected.value.filter((year) => available.includes(year))
})

const aggregated = computed(() =>
  aggregateByYear(props.transactions, selected.value, measure.value))

const categories = computed(() => Object.keys(aggregated.value).sort())
const canCompare = computed(() => selected.value.length >= MIN_YEARS_FOR_DEVIATION)

function toggleYear(year: string) {
  selected.value = selected.value.includes(year)
    ? selected.value.filter((other) => other !== year)
    : [...selected.value, year].sort()
}

function barOptions(): ChartConfiguration['options'] {
  const chrome = palette.chrome()
  return {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      y: {
        ticks: {
          color: chrome.textSecondary,
          callback: (value) => new Intl.NumberFormat(localeOf(language.value), {
            notation: 'compact',
          }).format(Number(value)),
        },
        grid: { color: chrome.grid },
      },
      x: { ticks: { color: chrome.textSecondary }, grid: { display: false } },
    },
    plugins: {
      legend: { labels: { color: chrome.textSecondary, usePointStyle: true, boxWidth: 8 } },
      tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label}: ${money(ctx.parsed.y)}` } },
    },
  }
}

const bars = (labels: string[]): ChartConfiguration => ({
  type: 'bar',
  data: {
    labels,
    datasets: selected.value.map((year, index) => ({
      label: year,
      data: labels.map((category) => aggregated.value[category]?.[year] ?? 0),
      backgroundColor: palette.series(index),
    })),
  },
  options: barOptions(),
})

const comparisonChart = computed(() => bars(categories.value))

const deviationChart = computed(() =>
  bars(categoriesByDeviation(aggregated.value, selected.value, TOP_CATEGORY_COUNT)))

/**
 * Each year's composition as a ranked list rather than a ring. The question is which
 * categories a year was made of and how they compare, and a ranked bar answers it directly;
 * reading the same from the angles of a ring is guesswork.
 */
const sharesPerYear = computed(() => selected.value.map((year) => ({
  year,
  rows: sharesForYear(aggregated.value, year),
})))
</script>

<template>
  <div class="comparison">
    <div class="card filters-inline">
      <fieldset class="field">
        <legend class="stat-label">{{ t('selectYears') }}</legend>
        <div id="comparison-year-selector" class="year-chips">
          <label v-for="year in years" :key="year" :class="{ 'is-on': selected.includes(year) }">
            <input type="checkbox" :checked="selected.includes(year)" @change="toggleYear(year)">
            {{ year }}
          </label>
        </div>
      </fieldset>

      <label class="field">
        <span class="stat-label">{{ t('chartType') }}</span>
        <select id="comparison-chart-type-select" v-model="shape">
          <option value="bar">{{ t('barChart') }}</option>
          <option value="shares">{{ t('sharesPerYear') }}</option>
        </select>
      </label>

      <label class="field">
        <span class="stat-label">{{ t('comparisonDataLabel') }}</span>
        <select id="comparison-data-type-select" v-model="measure">
          <option value="net">{{ t('comparisonNet') }}</option>
          <option value="income">{{ t('comparisonIncome') }}</option>
        </select>
      </label>
    </div>

    <p v-if="!selected.length" id="no-comparison-data" class="card empty-note">
      {{ t('noComparisonData') }}
    </p>

    <template v-else>
      <section v-if="shape === 'bar'" id="comparison-chart-container" class="card">
        <h3 class="card-title">{{ t('comparisonTitle') }}</h3>
        <LineChart :config="comparisonChart" :label="t('comparisonTitle')" />
      </section>

      <div v-else id="comparison-pie-charts-container" class="shares">
        <section v-for="entry in sharesPerYear" :key="entry.year" class="card">
          <h3 class="card-title">{{ entry.year }}</h3>
          <p v-if="!entry.rows.length" class="empty-note">{{ t('noCategoryData') }}</p>
          <div v-else class="meter-list">
            <div v-for="(row, rank) in entry.rows" :key="row.category" class="meter-row">
              <span class="meter-name"><span>{{ row.category }}</span></span>
              <span class="meter-track">
                <span
                  class="meter-fill"
                  :style="{
                    width: `${(row.total / entry.rows[0]!.total) * 100}%`,
                    background: palette.ranked(rank, entry.rows.length),
                  }"
                />
              </span>
              <span class="meter-figures"><span>{{ money(row.total) }}</span></span>
            </div>
          </div>
        </section>
      </div>

      <p v-if="!canCompare" id="no-comparison-deviation-data" class="card empty-note">
        {{ t('noComparisonDeviationData') }}
      </p>
      <section v-else id="comparison-deviation-chart-container" class="card">
        <h3 class="card-title">{{ t('comparisonDeviationTitle') }}</h3>
        <LineChart :config="deviationChart" :label="t('comparisonDeviationTitle')" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.comparison {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.filters-inline {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1.5rem;
}

.filters-inline fieldset {
  border: 0;
  margin: 0;
  padding: 0;
}

.year-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.35rem;
}

.year-chips label {
  padding: 0.35rem 0.7rem;
  border: 1px solid var(--border-strong);
  border-radius: 999px;
  cursor: pointer;
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}

.year-chips label.is-on {
  border-color: var(--accent);
  background: var(--accent-wash);
  color: var(--accent);
  font-weight: 600;
}

.year-chips input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.shares {
  display: grid;
  gap: 1.5rem;
  grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
}
</style>
