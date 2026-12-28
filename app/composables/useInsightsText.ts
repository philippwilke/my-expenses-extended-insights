import { CurrencyService } from '#shared/analysis/CurrencyService.js'
import { INSIGHTS_TRANSLATIONS as PACKS } from '#shared/i18n/insights.js'
import { localeOf } from '#shared/i18n'

/** The packs are plain JS, so their shape is stated once, here. */
type Pack = Record<string, string | string[]>
const TRANSLATIONS = PACKS as unknown as Record<string, Pack>

/** The insights pages' strings, plus the two formats every view needs. */
export function useInsightsText() {
  const { language } = usePreferences()
  const { currency } = useInsights()

  const pack = computed(() => TRANSLATIONS[language.value] ?? TRANSLATIONS.de!)

  const t = (key: string) => {
    const value = pack.value[key] ?? TRANSLATIONS.de![key]
    return typeof value === 'string' ? value : key
  }

  const format = (key: string, params: Record<string, string | number>) =>
    Object.entries(params).reduce(
      (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
      t(key),
    )

  const months = computed(() => (pack.value.months ?? []) as string[])

  const targetCurrency = computed(() =>
    CurrencyService.parseSelection(currency.value).currency as string)

  const money = (amount: number) =>
    new Intl.NumberFormat(localeOf(language.value), {
      style: 'currency',
      currency: targetCurrency.value,
    }).format(amount)

  const percent = (share: number) =>
    new Intl.NumberFormat(localeOf(language.value), {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(share)

  return { t, format, months, money, percent, targetCurrency }
}
