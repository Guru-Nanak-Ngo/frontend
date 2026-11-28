<script setup lang="ts">
/**
 * Shows a translated message for an API error, plus the request ID for
 * server errors so staff can quote it. Never shows response bodies.
 */
import { computed } from 'vue'
import { ApiError, apiErrorMessageKey } from '@/api/client'
import { t } from '@/i18n'

const props = defineProps<{ error: unknown }>()

const message = computed(() =>
  props.error instanceof ApiError ? t(apiErrorMessageKey[props.error.kind]) : t('errors.server'),
)
const requestId = computed(() =>
  props.error instanceof ApiError && (props.error.kind === 'server' || props.error.kind === 'client')
    ? props.error.requestId
    : null,
)
</script>

<template>
  <div class="api-error" role="alert">
    <p>{{ message }}</p>
    <p v-if="requestId" class="request-id">{{ t('errors.requestId', { id: requestId }) }}</p>
    <slot />
  </div>
</template>

<style scoped>
.api-error {
  margin: var(--space-3) 0;
  padding: var(--space-2) var(--space-3);
  border-left: 4px solid var(--color-alert);
  background: var(--color-alert-surface);
  color: var(--color-alert);
}

.api-error p {
  margin: 0;
}

.request-id {
  color: var(--color-text-muted);
  font-size: 0.875rem;
}
</style>
