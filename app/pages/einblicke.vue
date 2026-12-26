<script setup lang="ts">
import type { StoredUpload } from '#shared/uploads'
import type { CurrencyMode, ViewName } from '~/composables/useInsights'

const {
  transactions, sourceLabel, loading, error, view, currency, year, month, years,
  categories, selectedCategories, filtered, inCategories, previousPeriod,
  hasComparablePeriod, missingRates, load, clear,
} = useInsights()

const { t, format, months } = useInsightsText()

const VIEWS: ViewName[] = ['dashboard', 'cashflow', 'timeline', 'comparison', 'transactions']
const CURRENCIES: CurrencyMode[] = ['EUR_CONVERTED', 'EUR_ONLY', 'JPY_CONVERTED', 'JPY_ONLY']
const CURRENCY_LABELS: Record<CurrencyMode, string> = {
  EUR_CONVERTED: 'currencyEurConverted',
  EUR_ONLY: 'currencyEurOnly',
  JPY_CONVERTED: 'currencyJpyConverted',
  JPY_ONLY: 'currencyJpyOnly',
}

/** Which views each control belongs to, so a filter never applies to a view that ignores it. */
const SHOWS = {
  period: ['dashboard', 'transactions', 'cashflow'],
  currency: ['dashboard', 'transactions', 'cashflow', 'comparison'],
  categories: ['dashboard', 'transactions', 'cashflow', 'timeline', 'comparison'],
} as const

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
            @click="view = name"
          >
            {{ t(`view${name.charAt(0).toUpperCase()}${name.slice(1)}`) }}
          </button>
        </div>
        <button id="reset-upload-btn" type="button" class="button button-quiet" @click="clear">
          {{ t('uploadNewFile') }}
        </button>
      </div>

      <p v-if="missingRates > 0" id="missing-rates-warning" class="card warning-note">
        {{ format('missingRatesWarning', { count: missingRates }) }}
      </p>

      <div id="filter-row" class="card filters" :data-view="view">
        <template v-if="(SHOWS.period as readonly string[]).includes(view)">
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

        <label v-if="(SHOWS.currency as readonly string[]).includes(view)" id="currency-filter" class="field">
          <span class="stat-label">{{ t('currencyLabel') }}</span>
          <select id="currency-select" v-model="currency">
            <option v-for="code in CURRENCIES" :key="code" :value="code">
              {{ t(CURRENCY_LABELS[code]) }}
            </option>
          </select>
        </label>

        <div v-if="(SHOWS.categories as readonly string[]).includes(view)" class="field">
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
      <ComparisonPanel
        v-else-if="view === 'comparison'"
        id="comparison-view"
        :transactions="inCategories"
        :years="years"
      />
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

.warning-note {
  border-left: 4px solid var(--status-warning);
  margin-bottom: 1.5rem;
}
</style>
