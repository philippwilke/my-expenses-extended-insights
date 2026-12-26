<script setup lang="ts">
import { Chart, type ChartConfiguration } from 'chart.js/auto'

const props = defineProps<{ config: ChartConfiguration, label: string }>()

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const { theme } = usePreferences()
let chart: Chart | null = null

function draw() {
  chart?.destroy()
  if (canvas.value) chart = new Chart(canvas.value, props.config)
}

// Chart.js paints on canvas and cannot resolve CSS variables, so a theme change has to
// invalidate the colours the palette handed out and redraw.
watch(theme, () => {
  invalidatePaletteCache()
  nextTick(draw)
})

watch(() => props.config, draw, { deep: true })
onMounted(draw)
onBeforeUnmount(() => chart?.destroy())
</script>

<template>
  <div class="chart-frame">
    <canvas ref="canvas" :aria-label="label" role="img" />
  </div>
</template>

<style scoped>
.chart-frame {
  position: relative;
  height: 20rem;
}
</style>
