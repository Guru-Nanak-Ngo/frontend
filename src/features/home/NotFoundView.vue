<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { t } from '@/i18n'
</script>

<template>
  <section class="state-page home">
    <span class="state-icon" aria-hidden="true"></span>
    <h1 class="page-title">{{ t('notFound.heading') }}</h1>
    <RouterLink class="button secondary" to="/">{{ t('notFound.backHome') }}</RouterLink>
  </section>
</template>

<style scoped>
.state-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  max-width: var(--content-max);
  margin: 0 auto;
  padding: var(--space-6) var(--space-4);
  text-align: center;
}

.state-icon {
  width: 4rem;
  height: 4rem;
  border: 6px solid var(--color-brand);
  border-top-color: var(--color-accent);
  border-radius: 50%;
  box-shadow: 0 0 0 8px var(--color-brand-tint);
}
</style>
