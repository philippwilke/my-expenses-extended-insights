<script setup lang="ts">
import { BreakdownService } from '#shared/analysis/BreakdownService.js'
import { palette } from '~/utils/palette.js'
import type { Transaction } from '~/composables/useInsights'

const props = defineProps<{ transactions: Transaction[], previous: Transaction[] }>()

// Five parts plus the leftover keeps the segmented bar at the six it stays readable at.
const FLOW_SEGMENTS = 5
const LABEL_FITS_AT_SHARE = 0.08

const { t, money, percent } = useInsightsText()
const { theme } = usePreferences()

const side = ref<'income' | 'expense'>('expense')
const mode = ref<'bars' | 'table'>('bars')
const path = ref<string[]>([])

// Chart colours are read from the tokens, which change with the theme.
watch(theme, () => invalidatePaletteCache())

watch(side, () => { path.value = [] })

type Slice = ReturnType<typeof BreakdownService.childrenOf>[number]

const labelOf = (item: Slice) =>
  BreakdownService.isOther(item) ? item.label! : (item.key || t('withoutSubcategory'))

const totals = computed(() => BreakdownService.totals(props.transactions) as Record<string, number>)

/** One whole split into its parts: expense categories plus what is left over. */
const flow = computed(() => {
  if (totals.value.income! <= 0 && totals.value.expense! <= 0) return null

  const categories = BreakdownService.fold(
    BreakdownService.childrenOf(props.transactions, { type: 'expense' }),
    FLOW_SEGMENTS,
    t('otherCategories'),
  )

  const parts = categories.map((item, index) => ({
    label: labelOf(item), amount: item.total, color: palette.series(index),
  }))
  if (totals.value.net! > 0) {
    parts.push({ label: t('netTitle'), amount: totals.value.net!, color: palette.good() })
  }

  const whole = parts.reduce((sum, part) => sum + part.amount, 0) || 1
  return parts.map((part) => ({ ...part, share: part.amount / whole }))
})

const items = computed(() =>
  BreakdownService.childrenOf(props.transactions, { path: path.value, type: side.value }))

const largest = computed(() => items.value[0]?.total || 1)
const canDrill = computed(() => items.value.some((item) => item.hasChildren))

const crumbs = computed(() => [
  { label: t(side.value === 'income' ? 'allIncome' : 'allExpenses'), depth: 0 },
  ...path.value.map((level, index) => ({
    label: level || t('withoutSubcategory'), depth: index + 1,
  })),
])
</script>

<template>
  <section class="cashflow">
    <KpiTiles :transactions="transactions" :previous="previous" />

    <section class="card" aria-labelledby="cf-flow-title">
      <h3 id="cf-flow-title" class="card-title">{{ t('flowTitle') }}</h3>

      <p v-if="!flow" class="empty-note">{{ t('noExpenseData') }}</p>
      <template v-else>
        <div
          id="cf-flow"
          class="flow-strip"
          role="img"
          :aria-label="flow.map((p) => `${p.label}: ${money(p.amount)}`).join(', ')"
        >
          <div
            v-for="part in flow"
            :key="part.label"
            class="flow-segment"
            :style="{ flex: `${part.amount} 1 0`, background: part.color }"
          >
            {{ part.share >= LABEL_FITS_AT_SHARE ? percent(part.share) : '' }}
          </div>
        </div>
        <div class="flow-legend">
          <span v-for="part in flow" :key="part.label" class="flow-legend-item">
            <span class="legend-swatch" :style="{ background: part.color }" />
            {{ part.label }} · {{ money(part.amount) }}
          </span>
        </div>
      </template>
    </section>

    <section class="card" aria-labelledby="cf-breakdown-title">
      <div class="panel-head">
        <h3 id="cf-breakdown-title" class="card-title">{{ t('breakdownTitle') }}</h3>
        <div class="toggles">
          <div class="segmented" role="group" :aria-label="t('breakdownTitle')">
            <button
              v-for="option in (['expense', 'income'] as const)"
              :key="option"
              type="button"
              :data-side="option"
              :aria-pressed="side === option"
              @click="side = option"
            >
              {{ t(option === 'income' ? 'allIncome' : 'allExpenses') }}
            </button>
          </div>
          <div class="segmented" role="group" :aria-label="t('tableTitle')">
            <button
              v-for="option in (['bars', 'table'] as const)"
              :key="option"
              type="button"
              :data-mode="option"
              :aria-pressed="mode === option"
              @click="mode = option"
            >
              {{ t(option === 'bars' ? 'viewBars' : 'viewTable') }}
            </button>
          </div>
        </div>
      </div>

      <nav id="cf-breadcrumb" class="breadcrumb" :aria-label="t('breakdownTitle')">
        <template v-for="(crumb, index) in crumbs" :key="crumb.depth">
          <span v-if="index > 0" aria-hidden="true">›</span>
          <span v-if="index === crumbs.length - 1" aria-current="page">{{ crumb.label }}</span>
          <button v-else type="button" :data-depth="crumb.depth" @click="path = path.slice(0, crumb.depth)">
            {{ crumb.label }}
          </button>
        </template>
      </nav>

      <p v-if="!items.length" class="empty-note">{{ t('noDataForSelection') }}</p>

      <template v-else-if="mode === 'bars'">
        <div id="cf-breakdown" class="meter-list">
          <component
            :is="item.hasChildren ? 'button' : 'div'"
            v-for="(item, rank) in items"
            :key="item.key"
            class="meter-row"
            :type="item.hasChildren ? 'button' : undefined"
            :data-drill="item.hasChildren ? JSON.stringify(item.path) : undefined"
            @click="item.hasChildren && (path = item.path)"
          >
            <span class="meter-name">
              <span>{{ labelOf(item) }}</span>
              <span v-if="item.hasChildren" class="meter-drill" aria-hidden="true">›</span>
            </span>
            <span class="meter-track">
              <span
                class="meter-fill"
                :style="{ width: `${(item.total / largest) * 100}%`, background: palette.ranked(rank, items.length) }"
              />
            </span>
            <span class="meter-figures">
              <span>{{ money(item.total) }}</span>
              <span class="meter-share">{{ percent(item.share) }}</span>
            </span>
          </component>
        </div>
        <p v-if="canDrill" id="cf-hint" class="form-hint">{{ t('drillHint') }}</p>
      </template>

      <div v-else class="table-scroll">
        <table id="cf-table" class="data-table">
          <thead>
            <tr>
              <th scope="col">{{ t('category') }}</th>
              <th scope="col" class="numeric">{{ t('amount') }}</th>
              <th scope="col" class="numeric">{{ t('shareLabel') }}</th>
              <th scope="col" class="numeric">{{ t('countLabel') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in items" :key="item.key">
              <td>{{ labelOf(item) }}</td>
              <td class="numeric">{{ money(item.total) }}</td>
              <td class="numeric">{{ percent(item.share) }}</td>
              <td class="numeric">{{ item.count }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </section>
</template>

<style scoped>
.cashflow {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 1rem;
}

.toggles {
  display: flex;
  gap: 0.5rem;
}
</style>
