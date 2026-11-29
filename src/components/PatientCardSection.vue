<script setup lang="ts">
/**
 * The patient's pass card for their open visit: shows the current card with
 * Replace, or Link card when there is none. After checkout it prompts staff
 * to collect the card (the backend releases it; an "expired" state is
 * proposed, team-requests B19). Emits the current card for the PatientBanner.
 */
import { computed, onMounted, ref } from 'vue'
import { listPatientVisits, type Visit } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import CardStatusBadge from '@/components/CardStatusBadge.vue'
import LinkCardPanel from '@/components/LinkCardPanel.vue'
import ReplaceCardPanel from '@/components/ReplaceCardPanel.vue'
import type { CardState } from '@/domain/cards'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ patientId: string; patientName: string }>()
const emit = defineEmits<{ card: [card: { code: string; state: CardState } | null] }>()

const auth = useAuthStore()

const visits = ref<Visit[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const replacing = ref(false)

const activeVisit = computed(() => visits.value.find((v) => v.status === 'active') ?? null)
const currentCard = computed(() => activeVisit.value?.active_tags[0] ?? null)
/** Latest visit closed in the last 24 h with no open visit: the card should be collected. */
const recentlyClosed = computed(() => {
  if (activeVisit.value) return null
  const last = visits.value.find((v) => v.status === 'checked_out' && v.closed_at)
  if (!last?.closed_at) return null
  return Date.now() - new Date(last.closed_at).getTime() < 24 * 3600 * 1000 ? last : null
})
const canAssign = computed(() => auth.can('tags.assign'))
/** Walk-ins: open a visit and link a card in one step. */
const canOpenWithCard = computed(() => canAssign.value && auth.can('visits.open'))
const walkIn = ref(false)
/** Replacing is a front-office task: needs card management as well as assignment. */
const canReplace = computed(() => canAssign.value && auth.can('tags.manage'))

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  replacing.value = false
  walkIn.value = false
  try {
    visits.value = await listPatientVisits(props.patientId)
  } catch (err) {
    error.value = err
    visits.value = []
  } finally {
    loading.value = false
    emit('card', currentCard.value ? { code: currentCard.value.code, state: 'active' } : null)
  }
}

onMounted(load)
defineExpose({ reload: load })
</script>

<template>
  <section class="patient-card" aria-labelledby="patient-card-title">
    <h2 id="patient-card-title">{{ t('cards.label') }}</h2>
    <p v-if="loading" class="hint" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else>
      <div v-if="currentCard" class="current">
        <span>{{ t('cards.link.current') }}:</span>
        <strong class="mono">{{ currentCard.code }}</strong>
        <CardStatusBadge state="active" />
        <span v-if="activeVisit" class="muted">· {{ activeVisit.visit_no }}</span>
      </div>

      <template v-if="currentCard && canReplace">
        <button v-if="!replacing" type="button" class="secondary" @click="replacing = true">{{ t('cards.replace.open') }}</button>
        <ReplaceCardPanel
          v-else
          :patient-id="patientId"
          :old-card="{ id: currentCard.id, code: currentCard.code }"
          @replaced="load"
          @cancel="replacing = false"
        />
      </template>

      <template v-else-if="activeVisit && !currentCard">
        <LinkCardPanel v-if="canAssign" :patient-id="patientId" :patient-name="patientName" @linked="load" />
        <p v-else class="muted">{{ t('cards.link.none') }}</p>
      </template>

      <template v-else-if="!activeVisit">
        <div v-if="recentlyClosed" class="warning" role="status">
          {{ t('cards.discharge.collect', { time: formatDateTime(recentlyClosed.closed_at) ?? '' }) }}
        </div>
        <p v-else class="muted">{{ t('cards.discharge.noVisit') }}</p>
        <template v-if="canOpenWithCard">
          <button v-if="!walkIn" type="button" class="secondary" @click="walkIn = true">{{ t('cards.link.openVisit') }}</button>
          <LinkCardPanel v-else :patient-id="patientId" :patient-name="patientName" open-visit @linked="load" />
        </template>
      </template>
    </template>
  </section>
</template>

<style scoped>
.patient-card {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.patient-card h2 {
  margin: 0 0 var(--space-2);
  font-size: 1.0625rem;
}

.current {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
}

.muted {
  color: var(--color-text-muted);
}
</style>
