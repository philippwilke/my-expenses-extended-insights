<template>
  <div class="page">
    <slot />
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
</style>
