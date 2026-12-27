<script setup lang="ts">
import { ALL_CURRENCIES, DEFAULT_CURRENCY } from '#shared/analysis/CurrencyService.js'
import type { StoredUpload } from '#shared/uploads'
import type { CurrencySelection, ViewName } from '~/composables/useInsights'

const {
  transactions, sourceLabel, loading, error, view, currency, year, month, years,
  categories, selectedCategories, currencyOptions, filtered, inCategories, previousPeriod,
  hasComparablePeriod, approximated, excludedCurrencies, load, clear,
  timeframe, timelineMode, comparisonYears, comparisonShape, comparisonMeasure,
} = useInsights()

const { t, format, months } = useInsightsText()

const VIEWS: ViewName[] = ['dashboard', 'cashflow', 'timeline', 'comparison', 'transactions']
/**
 * One entry per currency in the export, plus the grouped one. A currency code is a code and
 * stays untranslated; only the grouped entry is a phrase, and it names what it groups into so
 * nobody has to guess which currency the figures above are counted in.
 */
const currencyLabel = (selection: CurrencySelection) =>
  selection === ALL_CURRENCIES
    ? format('currencyAllGrouped', { currency: DEFAULT_CURRENCY })
    : selection

const TIMEFRAMES = ['1m', '6m', '1y', '2y', '3y', '5y', '10y', 'max']

/**
 * Which views each control belongs to, so a filter never applies to a view that ignores it.
 * Every view's controls sit in the one filter bar; none grows a second one of its own.
 */
const SHOWS = {
  period: ['dashboard', 'transactions', 'cashflow'],
  currency: ['dashboard', 'transactions', 'cashflow', 'timeline', 'comparison'],
  categories: ['dashboard', 'transactions', 'cashflow', 'timeline', 'comparison'],
  timeline: ['timeline'],
  comparison: ['comparison'],
} as const

const shows = (control: keyof typeof SHOWS) =>
  (SHOWS[control] as readonly string[]).includes(view.value)

function toggleYear(year: string) {
  comparisonYears.value = comparisonYears.value.includes(year)
    ? comparisonYears.value.filter((other) => other !== year)
    : [...comparisonYears.value, year].sort()
}

const { data: uploads } = await useFetch<StoredUpload[]>('/api/uploads')
const available = computed(() =>
  (uploads.value ?? []).filter((upload) => upload.source === 'my-expenses'))

const categoriesOpen = ref(false)

function toggleCategory(category: string) {
  const next = new Set(selectedCategories.value)
  if (next.has(category)) next.delete(category)
  else next.add(category)
  selectedCategories.value = next
}

const allSelected = computed(() => selectedCategories.value.size === categories.value.length)

/**
 * Switching view, searching and closing the category panel without reaching for the mouse.
 * A shortcut that would overwrite what someone is typing is ignored while a field has focus,
 * except Escape, which has to work everywhere.
 */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    categoriesOpen.value = false
    return
  }

  if (event.metaKey || event.ctrlKey || event.altKey) return

  const target = event.target as HTMLElement | null
  const typing = target instanceof HTMLInputElement || target instanceof HTMLSelectElement
    || target instanceof HTMLTextAreaElement
  if (typing) return

  if (!transactions.value.length) return

  const digit = Number(event.key)
  if (digit >= 1 && digit <= VIEWS.length) {
    view.value = VIEWS[digit - 1]!
    event.preventDefault()
    return
  }

  if (event.key === '/') {
    view.value = 'transactions'
    event.preventDefault()
    nextTick(() => document.querySelector<HTMLInputElement>('#transaction-search')?.focus())
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <main>
    <h1>{{ t('pageTitle') }}</h1>

    <!-- Nothing loaded yet: pick one of the stored exports. -->
    <section v-if="!transactions.length" id="upload-section" class="card">
      <h2 class="card-title">{{ t('uploadCsvTitle') }}</h2>
      <p class="form-hint">{{ t('uploadCsvSubtitle') }}</p>

      <p v-if="!available.length" class="empty-note">
        Noch kein My-Expenses-Export gespeichert. Unter „Dateien“ einen hochladen.
      </p>
      <ul v-else class="picker-list">
        <li v-for="upload in available" :key="upload.id">
          <button type="button" class="picker-row" :data-upload="upload.id" @click="load(upload.id, upload.label)">
            <span class="picker-label">{{ upload.label }}</span>
            <span class="picker-meta">{{ upload.rows }} Zeilen</span>
          </button>
        </li>
      </ul>

      <p v-if="loading" class="form-hint">{{ t('loadingMessage') }}</p>
      <p v-if="error" id="upload-error" class="form-error" role="alert">{{ t(error) }}</p>
    </section>

    <template v-else>
      <div class="card toolbar">
        <div class="segmented views" role="group" :aria-label="t('pageTitle')">
          <button
            v-for="name in VIEWS"
            :key="name"
            type="button"
            class="view-btn"
            :data-view="name"
            :aria-pressed="view === name"
            :aria-keyshortcuts="String(VIEWS.indexOf(name) + 1)"
            :title="format('viewShortcut', { key: VIEWS.indexOf(name) + 1 })"
            @click="view = name"
          >
            {{ t(`view${name.charAt(0).toUpperCase()}${name.slice(1)}`) }}
          </button>
        </div>
        <button id="reset-upload-btn" type="button" class="button button-quiet" @click="clear">
          {{ t('uploadNewFile') }}
        </button>
      </div>

      <CurrencyNotices :approximated="approximated" :excluded="excludedCurrencies" />

      <div id="filter-row" class="card filters" :data-view="view">
        <template v-if="shows('period')">
          <label class="field">
            <span class="stat-label">{{ t('yearLabel') }}</span>
            <select id="year-select" v-model="year">
              <option value="all">{{ t('yearAll') }}</option>
              <option v-for="option in years" :key="option" :value="option">{{ option }}</option>
            </select>
          </label>

          <label class="field">
            <span class="stat-label">{{ t('monthLabel') }}</span>
            <select id="month-select" v-model="month">
              <option value="all">{{ t('monthAll') }}</option>
              <option v-for="(name, index) in months" :key="name" :value="String(index + 1).padStart(2, '0')">
                {{ name }}
              </option>
            </select>
          </label>
        </template>

        <!-- Hidden when the export leaves nothing to choose; see `selectionsFor`. -->
        <label v-if="shows('currency') && currencyOptions.length" id="currency-filter" class="field">
          <span class="stat-label">{{ t('currencyLabel') }}</span>
          <select id="currency-select" v-model="currency">
            <option v-for="option in currencyOptions" :key="option" :value="option">
              {{ currencyLabel(option) }}
            </option>
          </select>
        </label>

        <div v-if="shows('categories')" class="field">
          <span class="stat-label">{{ t('filterCategories') }}</span>
          <button
            id="open-category-modal-btn"
            type="button"
            class="button button-quiet categories-button"
            :aria-expanded="categoriesOpen"
            @click="categoriesOpen = !categoriesOpen"
          >
            {{ allSelected ? t('selectAll') : `${selectedCategories.size} / ${categories.length}` }}
          </button>
        </div>

        <template v-if="shows('timeline')">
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
            <select id="timeline-mode-select" v-model="timelineMode">
              <option value="periodic">{{ t('periodic') }}</option>
              <option value="cumulative">{{ t('cumulative') }}</option>
            </select>
          </label>
        </template>

        <template v-if="shows('comparison')">
          <fieldset class="field">
            <legend class="stat-label">{{ t('selectYears') }}</legend>
            <div id="comparison-year-selector" class="year-chips">
              <label
                v-for="option in years"
                :key="option"
                :class="{ 'is-on': comparisonYears.includes(option) }"
              >
                <input
                  type="checkbox"
                  :checked="comparisonYears.includes(option)"
                  @change="toggleYear(option)"
                >
                {{ option }}
              </label>
            </div>
          </fieldset>

          <label class="field">
            <span class="stat-label">{{ t('chartType') }}</span>
            <select id="comparison-chart-type-select" v-model="comparisonShape">
              <option value="bar">{{ t('barChart') }}</option>
              <option value="shares">{{ t('sharesPerYear') }}</option>
            </select>
          </label>

          <label class="field">
            <span class="stat-label">{{ t('comparisonDataLabel') }}</span>
            <select id="comparison-data-type-select" v-model="comparisonMeasure">
              <option value="net">{{ t('comparisonNet') }}</option>
              <option value="income">{{ t('comparisonIncome') }}</option>
            </select>
          </label>
        </template>

        <span class="source-note form-hint">{{ sourceLabel }}</span>
      </div>

      <div v-if="categoriesOpen" id="category-list-container" class="card categories">
        <div class="category-actions">
          <button
id="select-all-btn" type="button" class="button button-quiet"
                  @click="selectedCategories = new Set(categories)">
            {{ t('selectAll') }}
          </button>
          <button
id="deselect-all-btn" type="button" class="button button-quiet"
                  @click="selectedCategories = new Set()">
            {{ t('deselectAll') }}
          </button>
        </div>
        <ul class="category-list">
          <li v-for="category in categories" :key="category">
            <label>
              <input
type="checkbox" :checked="selectedCategories.has(category)"
                     @change="toggleCategory(category)">
              {{ category }}
            </label>
          </li>
        </ul>
      </div>

      <DashboardPanel
        v-if="view === 'dashboard'"
        id="dashboard-view"
        :transactions="filtered"
        :previous="previousPeriod"
        :has-comparable-period="hasComparablePeriod"
      />
      <CashflowPanel
        v-else-if="view === 'cashflow'"
        id="cashflow-view"
        :transactions="filtered"
        :previous="previousPeriod"
      />
      <TimelinePanel
        v-else-if="view === 'timeline'"
        id="timeline-view"
        :transactions="inCategories"
        :categories="categories.filter((c) => selectedCategories.has(c))"
      />
      <ComparisonPanel v-else-if="view === 'comparison'" id="comparison-view" :transactions="inCategories" />
      <TransactionsPanel v-else id="transactions-view" :transactions="filtered" />
    </template>
  </main>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.source-note {
  margin-left: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.categories-button {
  border: 1px solid var(--border-strong);
}

.filters fieldset {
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

.categories {
  margin-bottom: 1.5rem;
}

.category-actions {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.category-list {
  display: grid;
  gap: 0.25rem;
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 16rem;
  overflow-y: auto;
}

.category-list label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.4rem;
  border-radius: var(--radius-control);
  cursor: pointer;
}

.category-list label:hover {
  background: var(--surface-hover);
}
</style>
