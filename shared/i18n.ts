export const LOCALES = {
  de: 'de-DE',
  en: 'en-US',
  ja: 'ja-JP',
} as const

export type Language = keyof typeof LOCALES
export type Theme = 'light' | 'dark'

export const SUPPORTED_LANGUAGES = Object.keys(LOCALES) as Language[]
export const DEFAULT_LANGUAGE: Language = 'de'

export const LANGUAGE_NAMES: Record<Language, string> = {
  de: 'Deutsch',
  en: 'English',
  ja: '日本語',
}

/** Accepts anything a browser offers ("de-AT", "ja"), and falls back rather than failing. */
export function resolveLanguage(candidate: unknown): Language {
  const lang = String(candidate ?? '').split('-')[0] as Language
  return SUPPORTED_LANGUAGES.includes(lang) ? lang : DEFAULT_LANGUAGE
}

export function localeOf(language: unknown): string {
  return LOCALES[resolveLanguage(language)]
}

/** A pack holds every language's strings for one page. */
export type TranslationPack = Record<Language, Record<string, string>>
