import { ALL_CURRENCIES, CurrencyService } from '#shared/analysis/CurrencyService.js'
import { FilterService } from '#shared/analysis/FilterService.js'
import { PeriodService } from '#shared/analysis/PeriodService.js'
import { TransactionParser } from '#shared/analysis/TransactionParser.js'
import { mergeRates, monthsNeeded, nearestRate, rateIndex } from '#shared/analysis/rates.js'

export interface Transaction {
  date: string
  category: string
  subcategory: string
  categoryPath: string[]
  description: string
  amount: number
  currency: string
  displayAmount?: number
  /** Converted with a rate further from the booking than the approximation limit. */
  rateApproximate?: boolean
  rateDistanceDays?: number
  /** The day the rate used was published; null when none was needed. */
  rateDate?: string | null
}

/** A currency that cannot be grouped at all, with what it would have contributed. */
export interface ExcludedCurrency {
  currency: string
  count: number
  amount: number
}

interface CurrencyRun {
  transactions: Transaction[]
  approximated: Transaction[]
  excluded: ExcludedCurrency[]
}

/**
 * Either a currency code out of the loaded export, or `ALL_CURRENCIES`. Not a closed union:
 * the entries follow the export, and a fixed list would offer currencies nobody booked.
 */
export type CurrencySelection = string
export type ViewName = 'dashboard' | 'cashflow' | 'timeline' | 'comparison' | 'transactions'
export type TimelineMode = 'periodic' | 'cumulative'
export type ComparisonShape = 'bar' | 'shares'
export type ComparisonMeasure = 'net' | 'income'

/**
 * What the hand-written store used to hold. Every derived set is a `computed`, so selecting a
 * year no longer means remembering which four lists to recalculate and in which order.
 */
export function useInsights() {
  const transactions = useState<Transaction[]>('insights-transactions', () => [])
  const rates = useState<Record<string, unknown>>('insights-rates', () => ({}))
  const ratesAvailable = useState<boolean | null>('insights-rates-available', () => null)
  const loading = useState('insights-loading', () => false)
  const error = useState('insights-error', () => '')
  const sourceLabel = useState('insights-source', () => '')

  const view = useState<ViewName>('insights-view', () => 'dashboard')
  const currency = useState<CurrencySelection>('insights-currency', () => ALL_CURRENCIES)
  const year = useState('insights-year', () => 'all')
  const month = useState('insights-month', () => 'all')
  const selectedCategories = useState<Set<string>>('insights-categories', () => new Set())

  // The timeline and the comparison have filters of their own. They live here with the rest,
  // so every view's controls can share one filter bar instead of each growing a second one.
  const timeframe = useState('insights-timeframe', () => '1y')
  const timelineMode = useState<TimelineMode>('insights-timeline-mode', () => 'periodic')
  const comparisonYears = useState<string[]>('insights-comparison-years', () => [])
  const comparisonShape = useState<ComparisonShape>('insights-comparison-shape', () => 'bar')
  const comparisonMeasure = useState<ComparisonMeasure>('insights-comparison-measure', () => 'net')

  const filters = computed(() => ({
    year: year.value,
    month: month.value,
    categories: selectedCategories.value,
  }))

  const categories = computed(() =>
    [...new Set(transactions.value.map((t) => t.category))].sort())

  /** The entries the currency control offers; empty when there is nothing to choose between. */
  const currencyOptions = computed<CurrencySelection[]>(() =>
    CurrencyService.selectionsFor(transactions.value) as CurrencySelection[])

  // Indexed once per rate table rather than per transaction: a large export looks every row
  // up, and the table it searches is the same one every time.
  const ratesByCurrency = computed(() => rateIndex(rates.value))

  const converted = computed(() =>
    CurrencyService.process(
      transactions.value,
      currency.value,
      (date: string, code: string) => nearestRate(ratesByCurrency.value, date, code),
    ) as CurrencyRun)

  const processed = computed(() => converted.value.transactions)

  /** Rows whose conversion had to reach beyond the approximation limit, so sums can say so. */
  const approximated = computed(() => converted.value.approximated)

  /** Currencies left out of the grouped figures entirely, for the notice that must always show. */
  const excludedCurrencies = computed(() => converted.value.excluded)

  const inPeriod = computed(() => FilterService.byPeriod(processed.value, filters.value))
  const inCategories = computed(() => FilterService.byCategory(processed.value, filters.value))
  const filtered = computed(() => FilterService.byCategory(inPeriod.value, filters.value))

  const previousPeriod = computed(() =>
    FilterService.byCategory(PeriodService.previous(processed.value, filters.value), filters.value))
  const hasComparablePeriod = computed(() => PeriodService.hasComparablePeriod(filters.value))

  const years = computed(() =>
    [...new Set(transactions.value.map((t) => new Date(t.date).getFullYear()))]
      .sort((a, b) => b - a).map(String))

  /** Loads a stored export and the rates its foreign amounts need. */
  async function load(uploadId: string, label: string) {
    loading.value = true
    error.value = ''
    try {
      const { content } = await $fetch<{ content: string }>(`/api/uploads/${uploadId}`)
      const parsed = TransactionParser.parse(content) as { transactions: Transaction[], error?: string }
      if (parsed.error) {
        error.value = parsed.error
        return
      }

      transactions.value = parsed.transactions
      sourceLabel.value = label
      selectedCategories.value = new Set(parsed.transactions.map((t) => t.category))
      year.value = 'all'
      month.value = 'all'
      rates.value = await fetchRates(parsed.transactions)
    } catch (cause) {
      console.error('Loading the export failed:', cause)
      error.value = 'uploadError'
    } finally {
      loading.value = false
    }
  }

  /**
   * Only the months around a foreign amount are asked for, and a month that does not answer
   * is simply absent from the table rather than failing the whole load - the closest rate that
   * did arrive then stands in, and `CurrencyService` says how far away it was.
   */
  async function fetchRates(items: Transaction[]) {
    const months = monthsNeeded(items, (t: Transaction) => CurrencyService.currencyOf(t))
    if (!months.length) return {}

    const answers = await Promise.all(months.map(async (yearMonth: string) => {
      const [y, m] = yearMonth.split('-')
      try {
        return await $fetch(`/api/rates/${y}/${m}`)
      } catch {
        return null
      }
    }))

    ratesAvailable.value = answers.some(Boolean)
    return mergeRates({}, answers.filter(Boolean))
  }

  function clear() {
    transactions.value = []
    rates.value = {}
    sourceLabel.value = ''
    error.value = ''
    selectedCategories.value = new Set()
    year.value = 'all'
    month.value = 'all'
  }

  /**
   * The selection outlives both the view and the loaded file, so it can name a currency the
   * new export does not hold, or still carry the old `<CODE>_<MODE>` encoding. Either would
   * show empty views with no hint why, so anything the export cannot offer falls back to the
   * grouped entry, which every export supports.
   */
  watch(currencyOptions, (options) => {
    if (!options.includes(currency.value)) currency.value = ALL_CURRENCIES
  }, { immediate: true })

  // A year that leaves the export is dropped rather than compared as empty.
  watch(years, (available) => {
    comparisonYears.value = comparisonYears.value.filter((entry) => available.includes(entry))
  })

  return {
    transactions,
    sourceLabel,
    loading,
    error,
    view,
    currency,
    year,
    month,
    years,
    categories,
    selectedCategories,
    currencyOptions,
    timeframe,
    timelineMode,
    comparisonYears,
    comparisonShape,
    comparisonMeasure,
    filters,
    processed,
    inPeriod,
    inCategories,
    filtered,
    previousPeriod,
    hasComparablePeriod,
    approximated,
    excludedCurrencies,
    ratesAvailable,
    load,
    clear,
  }
}
