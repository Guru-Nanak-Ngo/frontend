<script setup lang="ts">
/**
 * Link a blank pass card to the patient's open visit (front office).
 * Checks the card first and refuses one that is already active, expired or
 * void; only an unassigned card is paired (POST /tags/pair with patient_id,
 * which uses the patient's active visit).
 */
import { ref } from 'vue'
import { ApiError } from '@/api/client'
import { pairTag, scanTag } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import QrScanInput from '@/components/QrScanInput.vue'
import { cardStateFromTag } from '@/domain/cards'
import { t } from '@/i18n'

const props = defineProps<{
  patientId: string
  patientName: string
  /** Walk-ins: open an outpatient visit if the patient has none (needs `visits.open`). */
  openVisit?: boolean
  /** Focus the scan field straight away (e.g. in the check-in dialog). */
  autofocus?: boolean
}>()
const emit = defineEmits<{ linked: [code: string] }>()

const busy = ref(false)
const problem = ref<string | null>(null)
const error = ref<unknown>(null)
const linkedCode = ref<string | null>(null)

async function onScan(value: string): Promise<void> {
  if (busy.value) return
  busy.value = true
  problem.value = null
  error.value = null
  try {
    const check = await scanTag(value, 'card_link')
    const state = cardStateFromTag(check.tag.status)
    if (state === 'active') {
      problem.value = t('cards.link.alreadyActive')
      return
    }
    if (state !== 'unassigned') {
      problem.value = t('cards.link.unusable')
      return
    }
    const linked = await pairTag({ value, patient_id: props.patientId, ...(props.openVisit ? { open_visit: true } : {}) })
    linkedCode.value = linked.code
    emit('linked', linked.code)
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'not_found') problem.value = t('cards.scan.notFound')
    // The card was checked as unused, so a conflict means the patient already has one.
    else if (err instanceof ApiError && err.kind === 'conflict') problem.value = t('cards.link.patientHasCard')
    // Lost/retired were ruled out above, so a 422 means there is no open visit.
    else if (err instanceof ApiError && err.kind === 'validation') problem.value = t('cards.link.noVisit')
    else error.value = err
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="link-card" aria-labelledby="link-card-title">
    <h3 id="link-card-title">{{ t('cards.link.title') }}</h3>
    <p v-if="linkedCode" class="notice" role="status">{{ t('cards.link.done', { code: linkedCode, name: patientName }) }}</p>
    <template v-else>
      <p class="hint">{{ t('cards.link.intro') }}</p>
      <QrScanInput id-prefix="link" :autofocus="autofocus ?? false" :busy="busy" @scan="onScan" />
      <p v-if="problem" class="warning" role="alert">{{ problem }}</p>
      <ApiErrorMessage v-if="error" :error="error" />
    </template>
  </section>
</template>

<style scoped>
.link-card h3 {
  margin: 0 0 var(--space-1);
  font-size: 1.0625rem;
}
</style>
