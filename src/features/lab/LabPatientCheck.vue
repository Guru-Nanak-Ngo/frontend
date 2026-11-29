<script setup lang="ts">
/**
 * Lab wristband check (POST /lab/scan). With an order: is this the order's
 * patient? Without: who is this, and what are their open orders?
 *
 * A wrong, unlinked, lost, retired or unknown card stops here. Even a match
 * needs staff to confirm name and date of birth with the patient: never
 * automatic. The scanned value stays in memory only.
 */
import { computed, ref } from 'vue'
import { ApiError } from '@/api/client'
import { labScan, type LabScanResult } from '@/api/lab'
import PatientBanner from '@/components/PatientBanner.vue'
import QrScanInput from '@/components/QrScanInput.vue'
import { t } from '@/i18n'

const props = defineProps<{ orderId?: string; idPrefix?: string }>()
const emit = defineEmits<{
  confirmed: [payload: { value: string; result: LabScanResult }]
  reset: []
}>()

const busy = ref(false)
const result = ref<LabScanResult | null>(null)
const value = ref<string | null>(null)
const problem = ref<string | null>(null)
const answer = ref<'yes' | 'no' | null>(null)

const dangers = computed(() => result.value?.alerts.filter((a) => a.level === 'danger') ?? [])
const warnings = computed(() => result.value?.alerts.filter((a) => a.level !== 'danger') ?? [])
/** Blocked: wrong patient, or a card that can't be trusted. */
const blocked = computed(() => !!result.value && (result.value.match === false || !result.value.patient || dangers.value.length > 0))

async function onScan(scanned: string): Promise<void> {
  if (busy.value) return
  busy.value = true
  problem.value = null
  result.value = null
  answer.value = null
  value.value = null
  emit('reset')
  try {
    result.value = await labScan(scanned, props.orderId)
    value.value = scanned
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'not_found') problem.value = t('lab.check.notFound')
    else if (err instanceof ApiError && err.kind === 'forbidden') problem.value = t('lab.check.forbidden')
    else if (err instanceof ApiError && err.kind === 'network') problem.value = t('errors.network')
    else if (err instanceof ApiError && err.kind === 'rate_limited') problem.value = t('lab.check.rateLimited')
    else problem.value = t('errors.server')
  } finally {
    busy.value = false
  }
}

function confirm(yes: boolean): void {
  answer.value = yes ? 'yes' : 'no'
  if (yes && result.value && value.value) emit('confirmed', { value: value.value, result: result.value })
}

function again(): void {
  result.value = null
  value.value = null
  answer.value = null
  problem.value = null
  emit('reset')
}
</script>

<template>
  <div class="lab-check">
    <QrScanInput v-if="!result" :id-prefix="idPrefix ?? 'lab-scan'" :autofocus="false" :busy="busy" :label="t('lab.check.scanLabel')" @scan="onScan" />
    <p v-if="problem" class="warning" role="alert">{{ problem }}</p>

    <template v-if="result">
      <div v-if="blocked" class="blocked" role="alert">
        <p class="blocked-title">{{ t('lab.check.stop') }}</p>
        <p v-for="(a, i) in dangers" :key="i">{{ a.message }}</p>
        <p v-if="!dangers.length">{{ t('lab.check.notConfirmed') }}</p>
      </div>
      <template v-else-if="result.patient">
        <PatientBanner :patient="result.patient" />
        <p v-for="(a, i) in warnings" :key="i" class="warning">{{ a.message }}</p>
        <div v-if="answer === null" class="confirm" role="group" aria-labelledby="lab-confirm-title">
          <p id="lab-confirm-title" class="confirm-title">{{ t('cards.scan.confirmTitle') }}</p>
          <p>{{ t('cards.scan.confirmBody') }}</p>
          <div class="confirm-buttons">
            <button type="button" @click="confirm(true)">{{ t('cards.scan.match') }}</button>
            <button type="button" class="danger" @click="confirm(false)">{{ t('cards.scan.noMatch') }}</button>
          </div>
        </div>
        <p v-else-if="answer === 'yes'" class="notice" role="status">{{ t('cards.scan.confirmed') }}</p>
        <p v-else class="blocked" role="alert">{{ t('lab.check.mismatch') }}</p>
      </template>
      <button type="button" class="secondary" @click="again">{{ t('lab.check.again') }}</button>
    </template>
  </div>
</template>

<style scoped>
.lab-check {
  display: grid;
  gap: var(--space-2);
}

.blocked {
  padding: var(--space-3);
  border: 2px solid var(--color-alert);
  border-radius: var(--radius);
  background: var(--color-alert-surface);
  color: var(--color-alert);
  font-weight: 600;
}

.blocked-title {
  margin: 0 0 var(--space-1);
  font-size: 1.125rem;
  font-weight: 800;
}

.confirm {
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
}

.confirm-title {
  margin: 0;
  font-weight: 700;
}

.lab-check > button.secondary {
  justify-self: start;
}
</style>
