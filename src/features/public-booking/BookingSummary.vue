<script setup lang="ts">
/** A patient's booking as the public API returns it: reference, status and the when/where. */
import { computed } from 'vue'
import type { PublicAppointment } from '@/api/publicBooking'
import { t } from '@/i18n'
import { formatDateTime, formatTime } from '@/i18n/format'
import { formatMoney, statusText, statusTone } from './publicText'

const props = defineProps<{ appointment: PublicAppointment }>()

const when = computed(
  () => `${formatDateTime(props.appointment.start_at) ?? ''} – ${formatTime(props.appointment.end_at) ?? ''}`,
)
const showFee = computed(() => props.appointment.fee.amount > 0)
</script>

<template>
  <div class="booking-summary">
    <p class="status" :class="`tone-${statusTone(props.appointment.status.value)}`" role="status">
      <strong>{{ props.appointment.status.label }}.</strong>
      {{ statusText(props.appointment.status.value) }}
    </p>
    <p v-if="props.appointment.rejection_reason" class="reason">
      {{ t('publicBooking.summary.rejectionReason', { reason: props.appointment.rejection_reason }) }}
    </p>
    <p v-if="props.appointment.cancellation_reason" class="reason">
      {{ t('publicBooking.summary.cancellationReason', { reason: props.appointment.cancellation_reason }) }}
    </p>
    <dl>
      <div>
        <dt>{{ t('publicBooking.summary.reference') }}</dt>
        <dd class="reference">{{ props.appointment.reference }}</dd>
      </div>
      <div>
        <dt>{{ t('publicBooking.review.when') }}</dt>
        <dd>{{ when }}</dd>
      </div>
      <div>
        <dt>{{ t('publicBooking.review.clinic') }}</dt>
        <dd>{{ props.appointment.department }}</dd>
      </div>
      <div v-if="props.appointment.practitioner">
        <dt>{{ t('publicBooking.review.doctor') }}</dt>
        <dd>{{ props.appointment.practitioner }}</dd>
      </div>
      <div>
        <dt>{{ t('publicBooking.review.visitType') }}</dt>
        <dd>{{ props.appointment.visit_type.label }}</dd>
      </div>
      <div>
        <dt>{{ t('publicBooking.review.patient') }}</dt>
        <dd>{{ props.appointment.patient.first_name }} · {{ props.appointment.patient.phone }}</dd>
      </div>
      <div v-if="showFee">
        <dt>{{ t('publicBooking.review.fee') }}</dt>
        <dd>{{ formatMoney(props.appointment.fee.amount, props.appointment.fee.currency) }}</dd>
      </div>
    </dl>
  </div>
</template>

<style scoped>
.status {
  margin: 0 0 var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-left: 4px solid var(--color-border-strong);
  border-radius: var(--radius);
  background: var(--color-surface-muted);
}

.tone-success {
  border-color: var(--color-success);
  background: var(--color-success-surface);
}

.tone-warning {
  border-color: var(--color-warning);
  background: var(--color-warning-surface);
}

.tone-alert {
  border-color: var(--color-alert);
  background: var(--color-alert-surface);
}

.reason {
  margin: 0 0 var(--space-3);
}

dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--space-3);
  margin: 0;
}

dt {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-weight: 650;
}

dd {
  margin: 0;
  font-weight: 600;
}

.reference {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  letter-spacing: 0.04em;
}
</style>
