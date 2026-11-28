<script setup lang="ts">
/**
 * Replace a patient's card (front office): reason required, then scan the new card.
 * Order is safe: check the new card is unused → link it (replace: true) →
 * only then void the old one (lost, or retired if damaged). A failure never
 * leaves the patient without a working card.
 */
import { computed, ref } from 'vue'
import { ApiError } from '@/api/client'
import { markTagLost, pairTag, retireTag, scanTag } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import QrScanInput from '@/components/QrScanInput.vue'
import { cardStateFromTag } from '@/domain/cards'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{
  patientId: string
  oldCard: { id: string; code: string }
}>()
const emit = defineEmits<{ replaced: [newCode: string]; cancel: [] }>()

const auth = useAuthStore()

const kind = ref<'lost' | 'damaged'>('lost')
const reason = ref('')
const reasonMissing = ref(false)
const busy = ref(false)
const problem = ref<string | null>(null)
const error = ref<unknown>(null)
const doneCode = ref<string | null>(null)
const voidFailed = ref(false)

const ready = computed(() => reason.value.trim().length > 0)

async function onScan(value: string): Promise<void> {
  if (busy.value) return
  problem.value = null
  error.value = null
  if (!ready.value) {
    reasonMissing.value = true
    return
  }
  busy.value = true
  try {
    // 1. The new card must be unused.
    const check = await scanTag(value, 'card_replace')
    const state = cardStateFromTag(check.tag.status)
    if (check.tag.id === props.oldCard.id) {
      problem.value = t('cards.replace.sameCard')
      return
    }
    if (state !== 'unassigned') {
      problem.value = state === 'active' ? t('cards.link.alreadyActive') : t('cards.link.unusable')
      return
    }
    // 2. Link it in place of the old one.
    const linked = await pairTag({ value, patient_id: props.patientId, replace: true })
    // 3. Void the old card with the reason.
    try {
      const note = reason.value.trim()
      if (kind.value === 'damaged' && auth.can('tags.manage')) await retireTag(props.oldCard.id, note)
      else await markTagLost(props.oldCard.id, note)
    } catch {
      voidFailed.value = true
    }
    doneCode.value = linked.code
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'not_found') problem.value = t('cards.scan.notFound')
    else if (err instanceof ApiError && err.kind === 'conflict') problem.value = t('cards.link.alreadyActive')
    else error.value = err
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="replace-card" aria-labelledby="replace-title">
    <h3 id="replace-title">{{ t('cards.replace.title', { code: oldCard.code }) }}</h3>

    <template v-if="doneCode">
      <p class="notice" role="status">{{ t('cards.replace.done', { code: doneCode, old: oldCard.code }) }}</p>
      <p v-if="voidFailed" class="warning" role="alert">{{ t('cards.replace.voidFailed', { old: oldCard.code }) }}</p>
      <button type="button" @click="emit('replaced', doneCode)">{{ t('cards.replace.finish') }}</button>
    </template>

    <template v-else>
      <fieldset class="kind">
        <legend>{{ t('cards.replace.why') }}</legend>
        <label class="checkbox"><input v-model="kind" type="radio" value="lost" /> {{ t('cards.replace.lost') }}</label>
        <label class="checkbox"><input v-model="kind" type="radio" value="damaged" /> {{ t('cards.replace.damaged') }}</label>
      </fieldset>
      <div class="field">
        <label for="replace-reason">{{ t('cards.replace.reason') }} *</label>
        <textarea
          id="replace-reason"
          v-model="reason"
          rows="2"
          maxlength="500"
          :aria-invalid="reasonMissing && !ready ? 'true' : 'false'"
          @input="reasonMissing = false"
        />
        <p v-if="reasonMissing && !ready" class="field-error">{{ t('cards.replace.reasonRequired') }}</p>
      </div>

      <QrScanInput id-prefix="replace" :autofocus="false" :busy="busy" :label="t('cards.replace.scanNew')" @scan="onScan" />

      <p v-if="problem" class="warning" role="alert">{{ problem }}</p>
      <ApiErrorMessage v-if="error" :error="error" />
      <button type="button" class="secondary" :disabled="busy" @click="emit('cancel')">{{ t('common.cancel') }}</button>
    </template>
  </section>
</template>

<style scoped>
.replace-card {
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 2px solid var(--color-warning);
  border-radius: var(--radius);
  background: var(--color-warning-surface);
}

.replace-card h3 {
  margin: 0 0 var(--space-2);
  font-size: 1.0625rem;
}

.kind {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  margin: 0 0 var(--space-2);
  padding: 0;
  border: 0;
}

.kind legend {
  font-weight: 600;
  margin-bottom: var(--space-1);
}
</style>
