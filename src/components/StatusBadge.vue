<script setup lang="ts">
/** Small coloured label for a status. Pass translated text; never a raw enum. */
defineProps<{
  label: string
  tone?: 'neutral' | 'success' | 'warning' | 'alert'
}>()
</script>

<template>
  <span class="status-badge" :class="`tone-${tone ?? 'neutral'}`">{{ label }}</span>
</template>

<style scoped>
.status-badge {
  display: inline-block;
  padding: 0 var(--space-2);
  border: 1px solid currentColor;
  border-radius: var(--radius);
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
}

.tone-neutral {
  color: var(--color-text-muted);
}

.tone-success {
  color: var(--color-success);
  background: var(--color-success-surface);
}

.tone-warning {
  color: var(--color-warning);
  background: var(--color-warning-surface);
}

.tone-alert {
  color: var(--color-alert);
  background: var(--color-alert-surface);
}
</style>
