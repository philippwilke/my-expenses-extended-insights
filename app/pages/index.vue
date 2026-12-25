<script setup lang="ts">
const { data: health } = await useFetch('/api/health')
</script>

<template>
  <main>
    <h1>My Expenses – Erweiterte Einblicke</h1>
    <p class="card-note">Version {{ health?.version }}</p>
  </main>
</template>
