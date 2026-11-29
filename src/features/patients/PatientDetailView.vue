<script setup lang="ts">
/** One patient's record: banner, details, edit, history and archive. */
import { computed, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { archivePatient, getPatient, type Patient } from '@/api/patients'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import PatientCardSection from '@/components/PatientCardSection.vue'
import PatientLabSection from '@/features/lab/PatientLabSection.vue'
import AdmitPatientPanel from '@/features/visits/AdmitPatientPanel.vue'
import type { CardState } from '@/domain/cards'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const admitting = ref(false)
const cardSection = ref<InstanceType<typeof PatientCardSection> | null>(null)
const router = useRouter()

const patient = ref<Patient | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)

/** National ID is masked until a staff member chooses to show it. */
const showNationalId = ref(false)
const confirmingArchive = ref(false)
const archiving = ref(false)
const archiveError = ref<unknown>(null)
const card = ref<{ code: string; state: CardState } | null>(null)

/** The ID document number (new `identification`, or legacy `national_id`). */
const idNumber = computed(() => patient.value?.identification?.number ?? patient.value?.national_id ?? null)
const idType = computed(() => patient.value?.identification?.type ?? (patient.value?.national_id ? 'national_id' : null))

const maskedNationalId = computed(() => {
  const id = idNumber.value
  if (!id) return null
  return id.length <= 3 ? '•••' : `${'•'.repeat(id.length - 3)}${id.slice(-3)}`
})

const nextOfKin = computed(() => patient.value?.next_of_kin)
const hasNextOfKin = computed(() =>
  Boolean(nextOfKin.value && (nextOfKin.value.name || nextOfKin.value.phone || nextOfKin.value.relationship)),
)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  showNationalId.value = false
  confirmingArchive.value = false
  try {
    patient.value = await getPatient(props.id)
  } catch (err) {
    loadError.value = err
    patient.value = null
  } finally {
    loading.value = false
  }
}

watch(() => props.id, load, { immediate: true })

async function confirmArchive(): Promise<void> {
  const current = patient.value
  if (!current || archiving.value) return
  archiving.value = true
  archiveError.value = null
  try {
    await archivePatient(current.id)
    await router.replace({ name: 'patients' })
  } catch (err) {
    archiveError.value = err
  } finally {
    archiving.value = false
  }
}
</script>

<template>
  <section>
    <RouterLink class="back-link" :to="{ name: 'patients' }">{{ t('patients.backToList') }}</RouterLink>

    <p v-if="loading && !patient" class="state-message" role="status">{{ t('common.loading') }}</p>

    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="patient">
      <PatientBanner :patient="patient" :card="card" />

      <div class="page-head">
        <div>
          <h1 class="page-title">{{ t('patients.recordHeading') }}</h1>
          <StatusBadge
            v-if="patient.registration_status"
            :label="t(`registration.status.${patient.registration_status}`)"
            :tone="patient.registration_status === 'registered' ? 'success' : 'warning'"
          />
        </div>
        <div class="buttons">
          <RouterLink
            v-if="patient.registration_status === 'provisional' && auth.can('patients.register')"
            class="button"
            :to="{ name: 'patient-register', params: { id: patient.id } }"
          >
            {{ t('registration.complete') }}
          </RouterLink>
          <RouterLink
            v-if="auth.can('appointments.create')"
            class="button"
            :to="{ name: 'appointment-new', query: { patient: patient.id } }"
          >
            {{ t('booking.bookForPatient') }}
          </RouterLink>
          <RouterLink
            v-if="auth.can('patients.update')"
            class="button"
            :to="{ name: 'patient-edit', params: { id: patient.id } }"
          >
            {{ t('patients.edit') }}
          </RouterLink>
        </div>
      </div>

      <div class="sections">
        <section aria-labelledby="contact-heading">
          <h2 id="contact-heading">{{ t('patients.sections.contact') }}</h2>
          <dl class="definition-list">
            <dt>{{ t('patients.fields.phone') }}</dt>
            <dd>{{ formatKenyanPhone(patient.phone) }}</dd>
            <dt>{{ t('patients.fields.email') }}</dt>
            <dd>{{ patient.email ?? t('common.none') }}</dd>
            <dt>{{ t('patients.fields.address') }}</dt>
            <dd>{{ patient.address ?? t('common.none') }}</dd>
          </dl>
        </section>

        <section aria-labelledby="identity-heading">
          <h2 id="identity-heading">{{ t('patients.sections.identity') }}</h2>
          <dl class="definition-list">
            <dt>{{ t('patients.fields.otherNames') }}</dt>
            <dd>{{ patient.other_names ?? t('common.none') }}</dd>
            <dt>{{ idType ? t(`registration.idTypes.${idType}`) : t('patients.fields.nationalId') }}</dt>
            <dd>
              <template v-if="idNumber">
                <span class="mono">{{ showNationalId ? idNumber : maskedNationalId }}</span>
                <button type="button" class="secondary small" @click="showNationalId = !showNationalId">
                  {{ showNationalId ? t('patients.hide') : t('patients.show') }}
                </button>
              </template>
              <template v-else>{{ t('common.none') }}</template>
            </dd>
          </dl>
        </section>

        <section v-if="patient.coverages?.length" aria-labelledby="cover-heading">
          <h2 id="cover-heading">{{ t('registration.cover') }}</h2>
          <dl v-for="cover in patient.coverages" :key="cover.member_number" class="definition-list">
            <dt>{{ cover.provider.toUpperCase() }}</dt>
            <dd>
              <span class="mono">{{ cover.member_number }}</span>
              <StatusBadge :label="`${cover.scheme ?? ''} · ${cover.status}`" :tone="cover.status === 'active' ? 'success' : 'warning'" />
            </dd>
          </dl>
        </section>

        <section aria-labelledby="kin-heading">
          <h2 id="kin-heading">{{ t('patients.sections.nextOfKin') }}</h2>
          <dl v-if="hasNextOfKin && nextOfKin" class="definition-list">
            <dt>{{ t('patients.fields.nextOfKinName') }}</dt>
            <dd>{{ nextOfKin.name ?? t('common.none') }}</dd>
            <dt>{{ t('patients.fields.nextOfKinPhone') }}</dt>
            <dd>{{ formatKenyanPhone(nextOfKin.phone) ?? t('common.none') }}</dd>
            <dt>{{ t('patients.fields.nextOfKinRelationship') }}</dt>
            <dd>{{ nextOfKin.relationship ?? t('common.none') }}</dd>
          </dl>
          <p v-else class="muted">{{ t('patients.noNextOfKin') }}</p>
        </section>

        <section aria-labelledby="record-heading">
          <h2 id="record-heading">{{ t('patients.sections.record') }}</h2>
          <dl class="definition-list">
            <dt>{{ t('patients.fields.source') }}</dt>
            <dd>{{ t(`patients.source.${patient.source}`) }}</dd>
            <dt>{{ t('patients.fields.portalAccount') }}</dt>
            <dd>{{ patient.has_portal_account ? t('patients.yes') : t('patients.no') }}</dd>
            <dt>{{ t('patients.columns.registered') }}</dt>
            <dd>{{ formatDateTime(patient.created_at) ?? t('common.none') }}</dd>
            <dt>{{ t('patients.fields.updated') }}</dt>
            <dd>{{ formatDateTime(patient.updated_at) ?? t('common.none') }}</dd>
          </dl>
          <p v-if="auth.can('audit_logs.view')">
            <RouterLink
              :to="{ name: 'admin-audit-logs', query: { subject_type: 'patient', subject_id: patient.id } }"
            >
              {{ t('patients.history') }}
            </RouterLink>
          </p>
        </section>
      </div>

      <PatientCardSection
        v-if="auth.can('visits.view')"
        ref="cardSection"
        :patient-id="patient.id"
        :patient-name="patient.full_name"
        @card="card = $event"
      />

      <div v-if="auth.can('visits.open') && !admitting" class="admit-open">
        <button type="button" class="secondary" @click="admitting = true">{{ t('visits.admit.button') }}</button>
      </div>
      <AdmitPatientPanel
        v-if="admitting"
        :patient-id="patient.id"
        :patient-name="patient.full_name"
        @admitted="cardSection?.reload()"
        @close="admitting = false; cardSection?.reload()"
      />

      <PatientLabSection v-if="auth.can('lab_orders.view')" :patient-id="patient.id" />

      <section v-if="auth.can('patients.delete')" class="danger-zone" aria-labelledby="archive-heading">
        <h2 id="archive-heading">{{ t('patients.archive.heading') }}</h2>
        <ApiErrorMessage v-if="archiveError" :error="archiveError" />
        <button v-if="!confirmingArchive" type="button" class="secondary" @click="confirmingArchive = true">
          {{ t('patients.archive.button') }}
        </button>
        <div v-else class="confirm">
          <p>{{ t('patients.archive.warning', { number: patient.patient_no }) }}</p>
          <div class="confirm-buttons">
            <button type="button" class="danger" :disabled="archiving" @click="confirmArchive">
              {{ archiving ? t('common.saving') : t('patients.archive.confirm') }}
            </button>
            <button type="button" :disabled="archiving" @click="confirmingArchive = false">{{ t('common.cancel') }}</button>
          </div>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.sections {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: var(--space-4) var(--space-5);
}

.sections h2,
.danger-zone h2 {
  margin: 0 0 var(--space-2);
  font-size: 1.0625rem;
}

.mono {
  font-variant-numeric: tabular-nums;
  margin-right: var(--space-2);
}

button.small {
  min-height: 1.75rem;
  padding: 0 var(--space-2);
  font-size: var(--font-size-sm);
}

.danger-zone {
  margin-top: var(--space-5);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.confirm p {
  margin: 0 0 var(--space-2);
}
</style>
