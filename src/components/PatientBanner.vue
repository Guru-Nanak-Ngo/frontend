<script setup lang="ts">
/**
 * Patient identity strip for clinical screens (CLAUDE.md → UI conventions).
 * Shows two identifiers (name and date of birth) so staff can confirm them
 * with the patient. Allergies and the name alert are not in the backend's
 * patient object yet (team-requests B15), so they aren't shown; never invent them.
 */
import { computed } from 'vue'
import CardStatusBadge from '@/components/CardStatusBadge.vue'
import type { CardState } from '@/domain/cards'
import { t } from '@/i18n'
import { formatDate } from '@/i18n/format'

const props = defineProps<{
  patient: {
    full_name: string
    patient_no: string
    gender: string | null
    age: number | null
    /** Leave out (undefined) when the screen's data has no DOB; null shows "not recorded". */
    date_of_birth?: string | null
  }
  /** Visit number or queue token, when the screen has one (e.g. V-000042, queue 3). */
  token?: string | null
  /** The patient's pass card, when known (printed card number + state). */
  card?: { code: string; state: CardState } | null
}>()

const sex = computed(() => (props.patient.gender ? t(`patients.gender.${props.patient.gender}`) : null))
const dob = computed(() => formatDate(props.patient.date_of_birth))
</script>

<template>
  <section class="patient-banner" :aria-label="t('patients.banner.label')">
    <div class="identity">
      <p class="name">{{ patient.full_name }}</p>
      <p class="facts">
        <span>{{ sex ?? t('patients.banner.sexUnknown') }}</span>
        <span>{{ patient.age !== null ? t('patients.banner.age', { age: patient.age }) : t('patients.banner.ageUnknown') }}</span>
        <span v-if="patient.date_of_birth !== undefined">{{ t('patients.banner.dob') }}: {{ dob ?? t('patients.banner.dobUnknown') }}</span>
      </p>
    </div>
    <dl class="ids">
      <div>
        <dt>{{ t('patients.fields.patientNo') }}</dt>
        <dd class="mono">{{ patient.patient_no }}</dd>
      </div>
      <div v-if="token">
        <dt>{{ t('patients.banner.token') }}</dt>
        <dd class="mono">{{ token }}</dd>
      </div>
      <div v-if="card">
        <dt>{{ t('cards.label') }}</dt>
        <dd class="card">
          <span class="mono">{{ card.code }}</span>
          <CardStatusBadge :state="card.state" />
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.patient-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3) var(--space-5);
  margin-bottom: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border-left: 6px solid var(--color-accent);
  border-radius: var(--radius);
  background: var(--color-brand-tint);
}

.identity p {
  margin: 0;
}

.name {
  font-size: 1.375rem;
  font-weight: 800;
  color: var(--color-brand-dark);
}

.facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  color: var(--color-text);
}

.ids {
  display: flex;
  gap: var(--space-4);
  margin: 0;
}

.ids dt {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.ids dd {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
}

.ids dd.card {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 1rem;
}

.mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}
</style>
