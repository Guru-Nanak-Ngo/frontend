<script setup lang="ts">
/** Development-only preview of shared clinical components. Sample statuses only, no patient data. */
import ProgressStepper from '@/components/ProgressStepper.vue'
import WorkflowStatusBadge from '@/components/WorkflowStatusBadge.vue'
import { t } from '@/i18n'
import { WORKFLOWS, type Workflow } from '@/domain/workflows'

const workflows = Object.keys(WORKFLOWS) as Workflow[]
const allStatuses = (w: Workflow) => [...WORKFLOWS[w].steps, ...WORKFLOWS[w].branch, ...WORKFLOWS[w].exceptions]

const examples: { workflow: Workflow; status: string }[] = [
  { workflow: 'visit', status: 'with_doctor' },
  { workflow: 'visit', status: 'post_op' },
  { workflow: 'lab', status: 'in_analysis' },
  { workflow: 'lab', status: 'rejected' },
  { workflow: 'theatre', status: 'consent_signed' },
  { workflow: 'theatre', status: 'not_a_real_status' },
]
</script>

<template>
  <section>
    <h1>{{ t('dev.gallery') }}</h1>
    <p>{{ t('dev.galleryIntro') }}</p>

    <h2>{{ t('dev.statusBadges') }}</h2>
    <div v-for="workflow in workflows" :key="workflow" class="badges">
      <h3>{{ t(`stepper.label.${workflow}`) }}</h3>
      <WorkflowStatusBadge v-for="status in allStatuses(workflow)" :key="status" :workflow="workflow" :status="status" />
      <WorkflowStatusBadge :workflow="workflow" status="not_a_real_status" />
    </div>

    <h2>{{ t('dev.steppers') }}</h2>
    <div v-for="example in examples" :key="`${example.workflow}-${example.status}`" class="example">
      <p class="caption"><code>{{ example.workflow }} / {{ example.status }}</code></p>
      <ProgressStepper :workflow="example.workflow" :status="example.status" />
    </div>

    <h3>{{ t('dev.compact') }}</h3>
    <div class="example compact-example">
      <ProgressStepper workflow="lab" status="sample_collected" compact />
    </div>
  </section>
</template>

<style scoped>
.badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-muted);
}

.badges h3 {
  flex-basis: 100%;
  margin: 0;
  font-size: 1rem;
}

.example {
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-muted);
}

.caption {
  margin: 0 0 var(--space-2);
  color: var(--color-text-muted);
}

.compact-example {
  max-width: 24rem;
}
</style>
