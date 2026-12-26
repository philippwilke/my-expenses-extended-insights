import type { Language, Theme } from '#shared/i18n'
import { DEFAULT_LANGUAGE, resolveLanguage } from '#shared/i18n'

const THEME_KEY = 'theme'
const LANGUAGE_KEY = 'language'

/** localStorage is unavailable in private modes and inside sandboxed frames. */
function read(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* the preference simply is not remembered */
  }
}

/**
 * Theme and language, shared across the app. Both are stamped onto the document element:
 * Tailwind's utilities key off the `dark` class, the design tokens off `data-theme`, and the
 * two must never disagree.
 */
export function usePreferences() {
  const theme = useState<Theme>('theme', () => 'light')
  const language = useState<Language>('language', () => DEFAULT_LANGUAGE)

  function apply() {
    if (import.meta.server) return
    const root = document.documentElement
    root.classList.toggle('dark', theme.value === 'dark')
    root.dataset.theme = theme.value
    root.lang = language.value
  }

  function restore() {
    const stored = read(THEME_KEY)
    theme.value = stored === 'dark' || stored === 'light'
      ? stored
      : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    language.value = resolveLanguage(read(LANGUAGE_KEY) ?? navigator.language)
    apply()
  }

  function setTheme(next: Theme) {
    theme.value = next
    write(THEME_KEY, next)
    apply()
  }

  function setLanguage(next: unknown) {
    language.value = resolveLanguage(next)
    write(LANGUAGE_KEY, language.value)
    apply()
  }

  return {
    theme,
    language,
    restore,
    setTheme,
    setLanguage,
    toggleTheme: () => setTheme(theme.value === 'dark' ? 'light' : 'dark'),
  }
}
