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
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: var(--font-size-sm);
  font-weight: 700;
  white-space: nowrap;
  box-shadow: var(--shadow-1);
}

.status-badge::before {
  content: '';
  width: 0.5rem;
  height: 0.5rem;
  flex: none;
  border-radius: 50%;
  background: currentColor;
}

.tone-neutral {
  color: var(--color-text-muted);
  background: var(--color-surface-muted);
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
