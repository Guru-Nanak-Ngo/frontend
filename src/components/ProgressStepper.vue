<script setup lang="ts">
/**
 * Shows where a visit, lab order or theatre case is up to.
 * Display only: it never decides what can happen next (use `allowed_actions`).
 */
import { computed } from 'vue'
import { t } from '@/i18n'
import { statusLabelKey, stepperModel, type Workflow } from '@/domain/workflows'

const props = withDefaults(defineProps<{ workflow: Workflow; status: string; compact?: boolean }>(), {
  compact: false,
})

const model = computed(() => stepperModel(props.workflow, props.status))
const currentLabel = computed(() => t(statusLabelKey(props.workflow, props.status), { status: props.status }))
const listLabel = computed(() =>
  t(model.value.path === 'branch' ? 'stepper.branchLabel' : `stepper.label.${props.workflow}`),
)
</script>

<template>
  <div class="stepper" :class="{ compact }">
    <p v-if="model.offPath" class="off-path" :class="model.offPath" role="status">
      {{
        model.offPath === 'exception'
          ? t('stepper.exception', { status: currentLabel })
          : t('stepper.unknown', { status: currentLabel })
      }}
    </p>
    <p v-else-if="model.path === 'branch'" class="branch-note">{{ t('stepper.branchNote') }}</p>

    <ol :aria-label="listLabel">
      <li
        v-for="(step, index) in model.steps"
        :key="step.key"
        :class="step.state"
        :aria-current="step.state === 'current' ? 'step' : undefined"
      >
        <span class="marker" aria-hidden="true">
          <template v-if="step.state === 'done'">✓</template>
          <template v-else>{{ index + 1 }}</template>
        </span>
        <span class="label">{{ t(`status.${workflow}.${step.key}`) }}</span>
        <span class="visually-hidden">({{ t(`stepper.state.${step.state}`) }})</span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
  row-gap: var(--space-3);
}

li {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-1);
  padding: 0 var(--space-1);
  text-align: center;
}

/* Connectors: each step draws its own half-lines, so wrapped rows never
   draw outside the stepper. Left half joins the previous step, right half the next. */
li:not(:first-child)::before,
li:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 1rem;
  width: 50%;
  height: 3px;
  background: var(--color-border);
  z-index: 0;
}

li:not(:first-child)::before {
  left: 0;
}

li:not(:last-child)::after {
  right: 0;
}

li.done::after,
li.done + li::before {
  background: var(--color-brand);
}

.marker {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  border: 2px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-weight: 700;
  font-size: 0.875rem;
}

li.done .marker {
  border-color: var(--color-brand);
  background: var(--color-brand);
  color: var(--color-brand-contrast);
}

li.current .marker {
  border-color: var(--color-brand-dark);
  background: var(--color-accent);
  color: var(--color-accent-contrast);
  box-shadow: 0 0 0 4px var(--color-brand-tint);
}

.label {
  font-size: 0.8125rem;
  color: var(--color-text-muted);
  line-height: 1.25;
}

li.done .label {
  color: var(--color-text);
}

li.current .label {
  color: var(--color-brand-dark);
  font-weight: 700;
}

.off-path,
.branch-note {
  margin: 0 0 var(--space-2);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
}

.off-path.exception {
  background: var(--color-alert-surface);
  color: var(--color-alert);
  border-left: 4px solid var(--color-alert);
}

.off-path.unknown {
  background: var(--color-warning-surface);
  color: var(--color-warning);
  border-left: 4px solid var(--color-warning);
}

.branch-note {
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}

/* Compact: one row with only the current step's label visible. */
.compact ol {
  grid-template-columns: none;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
}

.compact .label {
  display: none;
}

.compact li.current .label {
  display: block;
  white-space: nowrap;
}

.compact .marker {
  width: 1.5rem;
  height: 1.5rem;
  font-size: 0.75rem;
}

.compact li::before,
.compact li::after {
  top: 0.75rem;
}
</style>
