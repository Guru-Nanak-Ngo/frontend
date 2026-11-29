<script setup lang="ts">
/**
 * Register (no id) or edit (with id) a patient.
 * Duplicates: the backend refuses an exact first name + phone + DOB match (409).
 * Staff are shown the existing record to open; nothing is merged (CLAUDE.md rule 3).
 */
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import {
  createPatient,
  GENDERS,
  getPatient,
  REGISTRATION_SOURCES,
  updatePatient,
  type Patient,
} from '@/api/patients'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import RegisteredCardStep from '@/components/RegisteredCardStep.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import {
  buildCreateBody,
  buildUpdateBody,
  duplicateFromError,
  emptyPatientForm,
  formFromPatient,
  isPatientFormDirty,
  patientServerErrors,
  todayIso,
  validatePatientForm,
  type DuplicatePointer,
  type PatientField,
  type PatientForm,
} from './patientRules'

const props = defineProps<{ id?: string }>()

const router = useRouter()

const mode = computed(() => (props.id ? 'edit' : 'create'))
const today = todayIso()

const original = ref<Patient | null>(null)
const initial = ref<PatientForm>(emptyPatientForm())
const form = reactive<PatientForm>(emptyPatientForm())

const clientErrors = ref<Partial<Record<PatientField, string>>>({})
const serverErrors = ref<Partial<Record<PatientField, string>>>({})
const submitError = ref<unknown>(null)
const duplicate = ref<DuplicatePointer | null>(null)

const loading = ref(false)
const loadError = ref<unknown>(null)
const saving = ref(false)
const saved = ref(false)
const auth = useAuthStore()
/** Set after a new patient is created, while front office links a pass card. */
const created = ref<Patient | null>(null)
const firstInput = ref<HTMLInputElement | null>(null)

const dirty = computed(() => !saved.value && isPatientFormDirty(initial.value, { ...form }))
useUnsavedChangesGuard(() => dirty.value)

const missingDob = computed(() => mode.value === 'create' && !form.date_of_birth)

function fieldError(field: PatientField): string | null {
  const key = clientErrors.value[field]
  return key ? t(key) : (serverErrors.value[field] ?? null)
}

function describedBy(field: PatientField, hintId?: string): string | undefined {
  const ids = [fieldError(field) ? `patient-${field}-error` : null, hintId ?? null].filter(Boolean)
  return ids.length ? ids.join(' ') : undefined
}

function resetForm(next: PatientForm): void {
  initial.value = { ...next }
  Object.assign(form, next)
}

async function load(): Promise<void> {
  if (!props.id) {
    original.value = null
    resetForm(emptyPatientForm())
    setTimeout(() => firstInput.value?.focus())
    return
  }
  loading.value = true
  loadError.value = null
  try {
    original.value = await getPatient(props.id)
    resetForm(formFromPatient(original.value))
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

watch(() => props.id, load, { immediate: true })

async function submit(): Promise<void> {
  if (saving.value) return
  submitError.value = null
  serverErrors.value = {}
  duplicate.value = null
  clientErrors.value = validatePatientForm(form, today)
  if (Object.keys(clientErrors.value).length) return

  saving.value = true
  try {
    let result: Patient
    if (original.value) {
      const body = buildUpdateBody(original.value, form)
      result = Object.keys(body).length ? await updatePatient(original.value.id, body) : original.value
    } else {
      result = await createPatient(buildCreateBody(form))
    }
    saved.value = true
    // New patient at the front desk: offer a pass card before opening the record.
    if (!original.value && auth.can('tags.assign')) created.value = result
    else await router.replace({ name: 'patient', params: { id: result.id } })
  } catch (err) {
    duplicate.value = duplicateFromError(err)
    if (err instanceof ApiError && err.kind === 'validation') serverErrors.value = patientServerErrors(err.fieldErrors)
    if (!duplicate.value) submitError.value = err
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="patient-form">
    <RouterLink
      class="back-link"
      :to="original ? { name: 'patient', params: { id: original.id } } : { name: 'patients' }"
    >
      {{ original ? t('patients.backToRecord') : t('patients.backToList') }}
    </RouterLink>

    <div class="page-head">
      <div>
        <h1 class="page-title">{{ mode === 'edit' ? t('patients.editHeading') : t('patients.registerHeading') }}</h1>
        <p v-if="original" class="page-intro">{{ original.full_name }} · {{ original.patient_no }}</p>
      </div>
    </div>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>

    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <RegisteredCardStep
      v-else-if="created"
      :patient-id="created.id"
      :patient-name="created.full_name"
      :patient-no="created.patient_no"
      :continue-label="t('cards.atRegistration.toRecord')"
      @continue="router.replace({ name: 'patient', params: { id: created.id } })"
    />

    <form v-else novalidate @submit.prevent="submit">
      <div v-if="duplicate" class="warning duplicate" role="alert">
        <p>
          <strong>{{ t('patients.duplicate.heading') }}</strong>
          {{ t('patients.duplicate.body', { number: duplicate.patientNo ?? '' }) }}
        </p>
        <div class="buttons">
          <RouterLink class="button" :to="{ name: 'patient', params: { id: duplicate.id } }">
            {{ t('patients.duplicate.open') }}
          </RouterLink>
        </div>
        <p class="hint">{{ t('patients.duplicate.different') }}</p>
      </div>
      <ApiErrorMessage v-if="submitError" :error="submitError" />

      <fieldset>
        <legend>{{ t('patients.sections.identity') }}</legend>
        <div class="grid">
          <div class="field">
            <label for="patient-first_name">{{ t('patients.fields.firstName') }} *</label>
            <input
              id="patient-first_name"
              ref="firstInput"
              v-model="form.first_name"
              maxlength="80"
              autocomplete="off"
              :aria-invalid="fieldError('first_name') ? 'true' : 'false'"
              :aria-describedby="describedBy('first_name')"
            />
            <p v-if="fieldError('first_name')" id="patient-first_name-error" class="field-error">{{ fieldError('first_name') }}</p>
          </div>
          <div class="field">
            <label for="patient-last_name">{{ t('patients.fields.lastName') }} *</label>
            <input
              id="patient-last_name"
              v-model="form.last_name"
              maxlength="80"
              autocomplete="off"
              :aria-invalid="fieldError('last_name') ? 'true' : 'false'"
              :aria-describedby="describedBy('last_name')"
            />
            <p v-if="fieldError('last_name')" id="patient-last_name-error" class="field-error">{{ fieldError('last_name') }}</p>
          </div>
          <div class="field">
            <label for="patient-other_names">{{ t('patients.fields.otherNames') }}</label>
            <input
              id="patient-other_names"
              v-model="form.other_names"
              maxlength="120"
              autocomplete="off"
              :aria-invalid="fieldError('other_names') ? 'true' : 'false'"
              :aria-describedby="describedBy('other_names')"
            />
            <p v-if="fieldError('other_names')" id="patient-other_names-error" class="field-error">{{ fieldError('other_names') }}</p>
          </div>
          <div class="field">
            <label for="patient-gender">{{ t('patients.fields.gender') }}</label>
            <select id="patient-gender" v-model="form.gender">
              <option value="">{{ t('patients.genderNotRecorded') }}</option>
              <option v-for="gender in GENDERS" :key="gender" :value="gender">{{ t(`patients.gender.${gender}`) }}</option>
            </select>
          </div>
          <div class="field">
            <label for="patient-date_of_birth">{{ t('patients.fields.dateOfBirth') }}</label>
            <input
              id="patient-date_of_birth"
              v-model="form.date_of_birth"
              type="date"
              min="1900-01-02"
              :max="today"
              :aria-invalid="fieldError('date_of_birth') ? 'true' : 'false'"
              :aria-describedby="describedBy('date_of_birth', missingDob ? 'patient-dob-warning' : undefined)"
            />
            <p v-if="fieldError('date_of_birth')" id="patient-date_of_birth-error" class="field-error">
              {{ fieldError('date_of_birth') }}
            </p>
            <p v-else-if="missingDob" id="patient-dob-warning" class="hint dob-warning">{{ t('patients.dobWarning') }}</p>
          </div>
          <div class="field">
            <label for="patient-national_id">{{ t('patients.fields.nationalId') }}</label>
            <input
              id="patient-national_id"
              v-model="form.national_id"
              maxlength="30"
              autocomplete="off"
              :aria-invalid="fieldError('national_id') ? 'true' : 'false'"
              :aria-describedby="describedBy('national_id')"
            />
            <p v-if="fieldError('national_id')" id="patient-national_id-error" class="field-error">{{ fieldError('national_id') }}</p>
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>{{ t('patients.sections.contact') }}</legend>
        <div class="grid">
          <div class="field">
            <label for="patient-phone">{{ t('patients.fields.phone') }} *</label>
            <input
              id="patient-phone"
              v-model="form.phone"
              type="tel"
              inputmode="tel"
              autocomplete="off"
              :aria-invalid="fieldError('phone') ? 'true' : 'false'"
              :aria-describedby="describedBy('phone', 'patient-phone-hint')"
            />
            <p id="patient-phone-hint" class="hint">{{ t('patients.phoneHint') }}</p>
            <p v-if="fieldError('phone')" id="patient-phone-error" class="field-error">{{ fieldError('phone') }}</p>
          </div>
          <div class="field">
            <label for="patient-email">{{ t('patients.fields.email') }}</label>
            <input
              id="patient-email"
              v-model="form.email"
              type="email"
              autocomplete="off"
              :aria-invalid="fieldError('email') ? 'true' : 'false'"
              :aria-describedby="describedBy('email')"
            />
            <p v-if="fieldError('email')" id="patient-email-error" class="field-error">{{ fieldError('email') }}</p>
          </div>
          <div class="field wide">
            <label for="patient-address">{{ t('patients.fields.address') }}</label>
            <textarea
              id="patient-address"
              v-model="form.address"
              rows="2"
              maxlength="500"
              :aria-invalid="fieldError('address') ? 'true' : 'false'"
              :aria-describedby="describedBy('address')"
            />
            <p v-if="fieldError('address')" id="patient-address-error" class="field-error">{{ fieldError('address') }}</p>
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>{{ t('patients.sections.nextOfKin') }}</legend>
        <div class="grid">
          <div class="field">
            <label for="patient-next_of_kin_name">{{ t('patients.fields.nextOfKinName') }}</label>
            <input
              id="patient-next_of_kin_name"
              v-model="form.next_of_kin_name"
              maxlength="150"
              autocomplete="off"
              :aria-invalid="fieldError('next_of_kin_name') ? 'true' : 'false'"
              :aria-describedby="describedBy('next_of_kin_name')"
            />
            <p v-if="fieldError('next_of_kin_name')" id="patient-next_of_kin_name-error" class="field-error">
              {{ fieldError('next_of_kin_name') }}
            </p>
          </div>
          <div class="field">
            <label for="patient-next_of_kin_phone">{{ t('patients.fields.nextOfKinPhone') }}</label>
            <input
              id="patient-next_of_kin_phone"
              v-model="form.next_of_kin_phone"
              type="tel"
              inputmode="tel"
              autocomplete="off"
              :aria-invalid="fieldError('next_of_kin_phone') ? 'true' : 'false'"
              :aria-describedby="describedBy('next_of_kin_phone')"
            />
            <p v-if="fieldError('next_of_kin_phone')" id="patient-next_of_kin_phone-error" class="field-error">
              {{ fieldError('next_of_kin_phone') }}
            </p>
          </div>
          <div class="field">
            <label for="patient-next_of_kin_relationship">{{ t('patients.fields.nextOfKinRelationship') }}</label>
            <input
              id="patient-next_of_kin_relationship"
              v-model="form.next_of_kin_relationship"
              maxlength="50"
              autocomplete="off"
              :aria-invalid="fieldError('next_of_kin_relationship') ? 'true' : 'false'"
              :aria-describedby="describedBy('next_of_kin_relationship')"
            />
            <p v-if="fieldError('next_of_kin_relationship')" id="patient-next_of_kin_relationship-error" class="field-error">
              {{ fieldError('next_of_kin_relationship') }}
            </p>
          </div>
        </div>
      </fieldset>

      <fieldset v-if="mode === 'create'">
        <legend>{{ t('patients.fields.source') }}</legend>
        <div class="radios">
          <label v-for="source in REGISTRATION_SOURCES" :key="source" class="checkbox">
            <input v-model="form.source" type="radio" name="patient-source" :value="source" />
            {{ t(`patients.source.${source}`) }}
          </label>
        </div>
      </fieldset>

      <p class="hint">{{ t('patients.requiredNote') }}</p>
      <div class="buttons">
        <button type="submit" :disabled="saving">
          {{ saving ? t('common.saving') : mode === 'edit' ? t('patients.saveChanges') : t('patients.registerSubmit') }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.patient-form {
  max-width: 60rem;
}

fieldset {
  margin: 0 0 var(--space-4);
  padding: var(--space-3) var(--space-4) var(--space-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

legend {
  padding: 0 var(--space-2);
  font-weight: 700;
  color: var(--color-brand-dark);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: 0 var(--space-4);
}

.grid .wide {
  grid-column: 1 / -1;
}

.radios {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  padding-bottom: var(--space-3);
}

.dob-warning {
  color: var(--color-warning);
}

.duplicate p {
  margin: 0 0 var(--space-2);
}

.duplicate .hint {
  margin: var(--space-2) 0 0;
}
</style>
