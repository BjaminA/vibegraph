<script setup lang="ts">
defineProps<{ id: number; customer: string; net: number; tax: number }>();
</script>

<template>
  <article>
    <h1>Invoice {{ id }}</h1>
    <p>{{ customer }}</p>
    <p>{{ (net + tax) / 100 }}</p>
  </article>
</template>
