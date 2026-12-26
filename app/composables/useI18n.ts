import type { TranslationPack } from '#shared/i18n'
import { DEFAULT_LANGUAGE, localeOf } from '#shared/i18n'

/**
 * Replaces the old translator, which walked the DOM replacing `data-i18n-key` attributes after
 * every change. Here the language is reactive state, so the template re-renders itself.
 */
export function useI18n(pack: TranslationPack) {
  const { language } = usePreferences()

  const t = (key: string) =>
    pack[language.value]?.[key] ?? pack[DEFAULT_LANGUAGE][key] ?? key

  return {
    language,
    t,
    format: (key: string, params: Record<string, string | number> = {}) =>
      Object.entries(params).reduce(
        (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
        t(key),
      ),
    locale: computed(() => localeOf(language.value)),
    number: (value: number) => value.toLocaleString(localeOf(language.value)),
    currency: (value: number, currency: string) =>
      new Intl.NumberFormat(localeOf(language.value), { style: 'currency', currency }).format(value),
  }
}
