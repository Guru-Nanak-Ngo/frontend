<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>

<template>
  <section class="state-page home">
    <span class="state-icon" aria-hidden="true"></span>
    <h1 class="page-title">{{ t('accessDenied.heading') }}</h1>
    <p v-if="auth.isWebUser" class="page-intro">{{ t('accessDenied.body') }}</p>
    <p v-else class="page-intro">{{ t('accessDenied.patientAccount') }}</p>
    <RouterLink v-if="auth.isWebUser" class="button secondary" to="/">{{ t('accessDenied.backHome') }}</RouterLink>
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
  position: relative;
  width: 4rem;
  height: 4rem;
  border: 6px solid var(--color-alert);
  border-radius: 50%;
  box-shadow: 0 0 0 8px var(--color-alert-surface);
}

.state-icon::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 50%;
  width: 6px;
  height: 1.5rem;
  border-radius: 3px;
  background: var(--color-alert);
  transform: translate(-50%, -50%);
}
</style>
