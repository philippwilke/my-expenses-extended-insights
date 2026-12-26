<script setup lang="ts">
import { LANGUAGE_NAMES, SUPPORTED_LANGUAGES } from '#shared/i18n'

const { status, signOut } = useAuth()
const { theme, language, setLanguage, toggleTheme } = usePreferences()

const NAV = [
  { to: '/', label: 'Dateien' },
  { to: '/einblicke', label: 'Einblicke' },
  { to: '/kontoauszug', label: 'Kontoauszug' },
  { to: '/abgleich', label: 'Abgleich' },
]
</script>

<template>
  <div class="shell">
    <nav v-if="status?.signedIn" class="topbar" aria-label="Hauptnavigation">
      <ul class="nav-links">
        <li v-for="item in NAV" :key="item.to">
          <NuxtLink :to="item.to">{{ item.label }}</NuxtLink>
        </li>
      </ul>

      <div class="nav-tools">
        <label class="visually-hidden" for="lang-select">Sprache</label>
        <select
          id="lang-select"
          :value="language"
          class="nav-select"
          @change="setLanguage(($event.target as HTMLSelectElement).value)"
        >
          <option v-for="code in SUPPORTED_LANGUAGES" :key="code" :value="code">
            {{ LANGUAGE_NAMES[code] }}
          </option>
        </select>

        <button
          id="theme-toggle"
          type="button"
          class="button button-quiet"
          :aria-pressed="theme === 'dark'"
          @click="toggleTheme"
        >
          {{ theme === 'dark' ? 'Hell' : 'Dunkel' }}
        </button>

        <button type="button" class="button button-quiet" @click="signOut">Abmelden</button>
      </div>
    </nav>

    <div class="page">
      <slot />
    </div>
  </div>
</template>

<style>
body {
  margin: 0;
  background: var(--surface-page);
  color: var(--text-primary);
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
}

.page {
  max-width: 72rem;
  margin: 0 auto;
  padding: 1.5rem;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  max-width: 72rem;
  margin: 0 auto;
  padding: 0.75rem 1.5rem 0;
}

.nav-links {
  display: flex;
  gap: 0.35rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.nav-links a {
  display: block;
  padding: 0.4rem 0.75rem;
  border-radius: var(--radius-control);
  color: var(--text-secondary);
  font-weight: 600;
  text-decoration: none;
}

.nav-links a:hover {
  background: var(--surface-hover);
}

.nav-links a.router-link-exact-active {
  background: var(--accent-wash);
  color: var(--accent);
}

.nav-tools {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.nav-select {
  padding: 0.4rem 0.5rem;
  border: 1px solid var(--border-hairline);
  border-radius: var(--radius-control);
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.875rem;
}
</style>
