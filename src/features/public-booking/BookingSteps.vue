<script setup lang="ts">
/** Step indicator for the patient booking wizard. */
import { t } from '@/i18n'

const props = defineProps<{ steps: readonly string[]; current: number }>()
</script>

<template>
  <nav class="booking-steps" :aria-label="t('publicBooking.steps.label')">
    <p class="visually-hidden" aria-live="polite">
      {{ t('publicBooking.steps.stepOf', { n: props.current + 1, total: props.steps.length }) }}:
      {{ t(`publicBooking.steps.${props.steps[props.current]}`) }}
    </p>
    <ol>
      <li
        v-for="(step, index) in props.steps"
        :key="step"
        :class="{ done: index < props.current, current: index === props.current }"
        :aria-current="index === props.current ? 'step' : undefined"
      >
        <span class="number" aria-hidden="true">{{ index < props.current ? '✓' : index + 1 }}</span>
        <span class="label">{{ t(`publicBooking.steps.${step}`) }}</span>
      </li>
    </ol>
  </nav>
</template>

<style scoped>
ol {
  display: flex;
  gap: var(--space-2);
  margin: 0 0 var(--space-4);
  padding: 0;
  list-style: none;
}

li {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--space-2);
  padding-bottom: var(--space-2);
  border-bottom: 4px solid var(--color-border);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-weight: 650;
}

li.done {
  border-color: var(--color-brand-light);
  color: var(--color-brand-dark);
}

li.current {
  border-color: var(--color-brand);
  color: var(--color-brand-dark);
}

.number {
  display: grid;
  flex: none;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 50%;
  background: var(--color-surface-muted);
}

li.current .number,
li.done .number {
  background: var(--color-brand);
  color: var(--color-brand-contrast);
}

@media (max-width: 40rem) {
  li:not(.current) .label {
    display: none;
  }
}
</style>
