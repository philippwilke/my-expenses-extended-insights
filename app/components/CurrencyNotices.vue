<script setup lang="ts">
import { APPROXIMATION_LIMIT_DAYS } from '#shared/analysis/CurrencyService.js'
import { localeOf } from '#shared/i18n'
import type { ExcludedCurrency, Transaction } from '~/composables/useInsights'

/**
 * What grouping had to do about the gaps in the rate table. It sits above the views rather
 * than inside one, so the same statement holds for whichever view is open - the figures it
 * qualifies are the same figures in all of them.
 */
const props = defineProps<{ approximated: Transaction[], excluded: ExcludedCurrency[] }>()

const { t, format, money } = useInsightsText()
const { language } = usePreferences()

const asDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(localeOf(language.value)) : '–'

/** Amounts here are the booked ones, so they carry the currency they were booked in. */
const booked = (amount: number, currency: string) =>
  new Intl.NumberFormat(localeOf(language.value), { style: 'currency', currency }).format(amount)

const limit = APPROXIMATION_LIMIT_DAYS as number

const sorted = computed(() =>
  [...props.approximated].sort((a, b) => (b.rateDistanceDays ?? 0) - (a.rateDistanceDays ?? 0)))
</script>

<template>
  <!-- An excluded currency is always said out loud; an approximation only when there is one. -->
  <section
    v-if="excluded.length"
    id="excluded-currency-notice"
    class="card warning-note"
    role="note"
  >
    <h3 class="card-title">{{ t('currencyExcludedTitle') }}</h3>
    <p v-for="entry in excluded" :key="entry.currency" class="notice-line">
      {{ format('currencyExcludedNotice', {
        currency: entry.currency,
        count: entry.count,
        amount: booked(entry.amount, entry.currency),
      }) }}
    </p>
  </section>

  <section v-if="approximated.length" id="approximate-rates-notice" class="card warning-note">
    <h3 class="card-title">{{ t('rateApproximateTitle') }}</h3>
    <p class="notice-line">
      {{ format('rateApproximateNotice', { count: approximated.length, days: limit }) }}
    </p>

    <details>
      <summary id="approximate-rates-toggle">{{ t('rateApproximateDetails') }}</summary>
      <div class="table-scroll">
        <table id="approximate-rates-list" class="data-table">
          <thead>
            <tr>
              <th scope="col">{{ t('date') }}</th>
              <th scope="col">{{ t('description') }}</th>
              <th scope="col" class="numeric">{{ t('originalAmount') }}</th>
              <th scope="col">{{ t('rateDateColumn') }}</th>
              <th scope="col" class="numeric">{{ t('rateDistanceColumn') }}</th>
              <th scope="col" class="numeric">{{ t('amount') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in sorted" :key="`${row.date}-${index}`">
              <td>{{ asDate(row.date) }}</td>
              <td>{{ row.description || '–' }}</td>
              <td class="numeric">{{ booked(row.amount, row.currency) }}</td>
              <td>{{ asDate(row.rateDate) }}</td>
              <td class="numeric">
                {{ format('rateDistanceDays', { days: row.rateDistanceDays ?? 0 }) }}
              </td>
              <td class="numeric">{{ money(row.displayAmount ?? 0) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </section>
</template>

<style scoped>
.warning-note {
  border-left: 4px solid var(--status-warning);
  margin-bottom: 1.5rem;
}

.notice-line {
  margin: 0;
}

.notice-line + .notice-line {
  margin-top: 0.4rem;
}

summary {
  margin-top: 0.75rem;
  cursor: pointer;
  color: var(--accent);
  font-size: 0.875rem;
}
</style>
