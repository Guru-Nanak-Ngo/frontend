<script setup lang="ts">
/**
 * Arrival registration (KYC) for a provisional patient.
 * 1. Possible duplicates (scores and reasons). Staff may confirm "same person"
 *    and merge the provisional record into the existing one (CLAUDE.md rule 3:
 *    staff-confirmed, provisional only, never automatic).
 * 2. SHA lookup with the patient's consent code (OTP). Not found or unavailable
 *    never blocks: register manually ("not verified with SHA").
 * 3. Register with SHA details (as received, read-only) or manual KYC.
 * `?appointment=<ULID>` returns to that appointment for check-in afterwards.
 */
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { getPatient, IDENTIFICATION_TYPES, MARITAL_STATUSES, type IdentificationType, type Patient } from '@/api/patients'
import {
  mergePatient,
  registerPatient,
  searchMatches,
  shaConsent,
  shaVerify,
  type MatchCandidate,
  type ShaVerifyResult,
} from '@/api/registration'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import RegisteredCardStep from '@/components/RegisteredCardStep.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import { formatKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDate, formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import { todayIso } from '@/features/patients/patientRules'
import {
  buildRegisterBody,
  kycFromPatient,
  needsIdentification,
  shaFullName,
  strongMatch,
  validateKyc,
  type KycErrors,
  type KycField,
  type KycForm,
} from './registrationRules'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const today = todayIso()

type Step = 'search' | 'sha' | 'register'
type ShaState = 'idle' | 'sending' | 'code_sent' | 'verifying' | 'verified' | 'existing' | 'not_found' | 'unavailable' | 'error'

const patient = ref<Patient | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)
const step = ref<Step>('search')
const notice = ref<string | null>(null)

// 1. Duplicates
const matches = ref<MatchCandidate[]>([])
const searching = ref(false)
const searchError = ref<unknown>(null)
const mergeTarget = ref<Patient | null>(null)
const merging = ref(false)
const mergeError = ref<unknown>(null)

// 2. SHA
const sha = reactive({ type: 'national_id' as IdentificationType, number: '', otp: '' })
const shaState = ref<ShaState>('idle')
const shaError = ref<unknown>(null)
const shaRequestId = ref<string | null>(null)
const maskedPhone = ref<string | null>(null)
const existing = ref<Patient | null>(null)
const verified = ref<ShaVerifyResult | null>(null)

// 3. Register
const method = ref<'manual' | 'sha'>('manual')
const form = reactive<KycForm>(kycFromPatient({ next_of_kin: {} } as Patient))
const errors = ref<KycErrors>({})
const saving = ref(false)
const saveError = ref<unknown>(null)
const done = ref(false)

const appointmentId = computed(() => (typeof route.query.appointment === 'string' ? route.query.appointment : null))
const canMerge = computed(() => auth.can('patients.merge'))
const idRequired = computed(() => method.value === 'manual' && (!form.date_of_birth || needsIdentification(form.date_of_birth, today)))
const membershipActive = computed(() => verified.value?.member.membership.status === 'active')

useUnsavedChangesGuard(() => !done.value && (step.value !== 'search' || shaState.value !== 'idle'))

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    patient.value = await getPatient(props.id)
    Object.assign(form, kycFromPatient(patient.value))
    if (patient.value.identification) {
      sha.type = patient.value.identification.type
      sha.number = patient.value.identification.number
    }
    if (patient.value.registration_status !== 'registered') await runSearch()
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

watch(() => props.id, load, { immediate: true })

async function runSearch(extra: { identification_type?: IdentificationType; identification_number?: string } = {}): Promise<void> {
  if (!patient.value) return
  searching.value = true
  searchError.value = null
  try {
    matches.value = await searchMatches({ patient_id: patient.value.id, ...extra })
  } catch (err) {
    searchError.value = err
    matches.value = []
  } finally {
    searching.value = false
  }
}

function askMerge(target: Patient): void {
  mergeTarget.value = target
  mergeError.value = null
}

async function confirmMerge(): Promise<void> {
  if (!patient.value || !mergeTarget.value || merging.value) return
  merging.value = true
  mergeError.value = null
  try {
    const target = await mergePatient(patient.value.id, mergeTarget.value.id)
    done.value = true
    await router.replace(
      appointmentId.value
        ? { name: 'appointment', params: { id: appointmentId.value } }
        : { name: 'patient', params: { id: target.id } },
    )
  } catch (err) {
    mergeError.value = err
  } finally {
    merging.value = false
  }
}

function goToSha(): void {
  step.value = 'sha'
  mergeTarget.value = null
}

async function sendCode(): Promise<void> {
  if (!patient.value || !sha.number.trim()) return
  shaState.value = 'sending'
  shaError.value = null
  existing.value = null
  try {
    const result = await shaConsent({ identification_type: sha.type, identification_number: sha.number.trim(), patient_id: patient.value.id })
    if ('existing_patient' in result) {
      existing.value = result.existing_patient
      shaState.value = 'existing'
    } else {
      shaRequestId.value = result.request_id
      maskedPhone.value = result.masked_phone
      sha.otp = ''
      shaState.value = 'code_sent'
    }
  } catch (err) {
    shaError.value = err
    shaState.value =
      err instanceof ApiError && err.kind === 'not_found'
        ? 'not_found'
        : err instanceof ApiError && (err.status === 503 || err.kind === 'network')
          ? 'unavailable'
          : 'error'
  }
}

async function verifyCode(): Promise<void> {
  if (!shaRequestId.value || !sha.otp.trim()) return
  shaState.value = 'verifying'
  shaError.value = null
  try {
    verified.value = await shaVerify(shaRequestId.value, sha.otp.trim())
    shaState.value = 'verified'
  } catch (err) {
    shaError.value = err
    shaState.value = 'code_sent'
  }
}

function useSha(): void {
  method.value = 'sha'
  step.value = 'register'
  errors.value = {}
}

function registerManually(): void {
  method.value = 'manual'
  if (sha.number.trim() && !form.identification_number) {
    form.identification_type = sha.type
    form.identification_number = sha.number.trim()
  }
  step.value = 'register'
  errors.value = {}
}

function fieldError(field: KycField): string | null {
  const key = errors.value[field]
  return key ? t(key) : null
}

const registered = ref<{ id: string; patient_no: string; full_name: string } | null>(null)

async function leaveAfterRegistration(patientId: string): Promise<void> {
  await router.replace(
    appointmentId.value ? { name: 'appointment', params: { id: appointmentId.value } } : { name: 'patient', params: { id: patientId } },
  )
}

async function submit(): Promise<void> {
  if (!patient.value || saving.value) return
  saveError.value = null
  errors.value = validateKyc(form, method.value, today)
  if (Object.keys(errors.value).length) return
  saving.value = true
  try {
    const result = await registerPatient(patient.value.id, buildRegisterBody(form, method.value, verified.value?.request_id))
    done.value = true
    notice.value = null
    // Front office can give the patient a pass card before moving on.
    patient.value = result
    if (auth.can('tags.assign')) registered.value = { id: result.id, patient_no: result.patient_no, full_name: result.full_name }
    else await leaveAfterRegistration(result.id)
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'conflict') {
      // Another record is registered with this ID: find it so staff can merge.
      step.value = 'search'
      notice.value = t('registration.idTaken')
      const idType = method.value === 'sha' ? verified.value?.member.identification.type : form.identification_type || undefined
      const idNumber = method.value === 'sha' ? verified.value?.member.identification.number : form.identification_number.trim()
      await runSearch({ identification_type: idType, identification_number: idNumber })
    } else {
      saveError.value = err
      if (err instanceof ApiError && err.kind === 'validation' && method.value === 'sha') {
        shaState.value = 'idle'
      }
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="registration">
    <RouterLink class="back-link" :to="{ name: 'registration-queue' }">{{ t('registration.backToQueue') }}</RouterLink>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="patient">
      <PatientBanner :patient="patient" />

      <div class="page-head">
        <div>
          <h1 class="page-title">{{ t('registration.heading') }}</h1>
          <p class="page-intro">{{ t('registration.intro') }}</p>
        </div>
        <StatusBadge
          :label="t(`registration.status.${patient.registration_status ?? 'provisional'}`)"
          :tone="patient.registration_status === 'registered' ? 'success' : 'warning'"
        />
      </div>

      <RegisteredCardStep
        v-if="registered"
        :patient-id="registered.id"
        :patient-name="registered.full_name"
        :patient-no="registered.patient_no"
        :continue-label="appointmentId ? t('cards.atRegistration.toAppointment') : t('cards.atRegistration.toRecord')"
        @continue="leaveAfterRegistration(registered.id)"
      />

      <div v-else-if="patient.registration_status === 'registered'" class="info" role="status">
        <p>{{ t('registration.already') }}</p>
        <RouterLink :to="{ name: 'patient', params: { id: patient.id } }">{{ t('registration.openRecord') }}</RouterLink>
      </div>

      <template v-else>
        <ol class="steps" :aria-label="t('registration.stepsLabel')">
          <li v-for="(s, i) in ['search', 'sha', 'register']" :key="s" :class="{ current: step === s }" :aria-current="step === s ? 'step' : undefined">
            <span class="step-no">{{ i + 1 }}</span> {{ t(`registration.steps.${s}`) }}
          </li>
        </ol>

        <p v-if="notice" class="warning" role="alert">{{ notice }}</p>

        <!-- 1. Possible duplicates -->
        <section v-if="step === 'search'" aria-labelledby="step-search">
          <h2 id="step-search">{{ t('registration.steps.search') }}</h2>
          <p v-if="searching" class="state-message" role="status">{{ t('registration.searching') }}</p>
          <ApiErrorMessage v-else-if="searchError" :error="searchError">
            <button type="button" @click="runSearch()">{{ t('common.retry') }}</button>
          </ApiErrorMessage>
          <template v-else>
            <p v-if="!matches.length" class="notice" role="status">{{ t('registration.noMatches') }}</p>
            <template v-else>
              <p>{{ t('registration.matchesIntro', { count: matches.length }) }}</p>
              <ul class="matches" role="list">
                <li v-for="match in matches" :key="match.patient.id" class="match" :class="{ strong: strongMatch(match.match_score) }">
                  <div class="match-head">
                    <span class="score" :aria-label="t('registration.score', { score: match.match_score })">{{ match.match_score }}</span>
                    <div>
                      <p class="match-name">{{ match.patient.full_name }} · <span class="mono">{{ match.patient.patient_no }}</span></p>
                      <p class="muted">
                        {{ t('patients.banner.dob') }}: {{ formatDate(match.patient.date_of_birth) ?? t('patients.banner.dobUnknown') }} ·
                        {{ formatKenyanPhone(match.patient.phone) }} ·
                        {{ t(`registration.status.${match.patient.registration_status ?? 'provisional'}`) }}
                      </p>
                    </div>
                  </div>
                  <ul class="reasons">
                    <li v-for="reason in match.reasons" :key="reason">{{ reason }}</li>
                  </ul>
                  <div class="buttons">
                    <RouterLink :to="{ name: 'patient', params: { id: match.patient.id } }" target="_blank">{{ t('registration.openRecordNewTab') }}</RouterLink>
                    <button v-if="canMerge" type="button" class="secondary" @click="askMerge(match.patient)">{{ t('registration.samePerson') }}</button>
                  </div>
                </li>
              </ul>
            </template>
            <div class="buttons step-buttons">
              <button type="button" @click="goToSha">
                {{ matches.length ? t('registration.noneMatch') : t('registration.continue') }}
              </button>
            </div>
          </template>
        </section>

        <!-- Merge confirm (from step 1 or an SHA "ID already belongs to") -->
        <div v-if="mergeTarget" class="confirm-panel" role="alertdialog" aria-labelledby="merge-title">
          <p id="merge-title" class="confirm-title">{{ t('registration.mergeTitle', { number: mergeTarget.patient_no }) }}</p>
          <p>{{ t('registration.mergeBody', { from: patient.patient_no, into: mergeTarget.patient_no }) }}</p>
          <ApiErrorMessage v-if="mergeError" :error="mergeError" />
          <div class="confirm-buttons">
            <button type="button" class="danger" :disabled="merging" @click="confirmMerge">
              {{ merging ? t('common.saving') : t('registration.mergeConfirm') }}
            </button>
            <button type="button" class="secondary" :disabled="merging" @click="mergeTarget = null">{{ t('common.cancel') }}</button>
          </div>
        </div>

        <!-- 2. SHA -->
        <section v-if="step === 'sha'" aria-labelledby="step-sha">
          <h2 id="step-sha">{{ t('registration.steps.sha') }}</h2>
          <p class="hint">{{ t('registration.shaIntro') }}</p>

          <form v-if="shaState !== 'verified'" class="grid" @submit.prevent="shaState === 'code_sent' ? verifyCode() : sendCode()">
            <div class="field">
              <label for="sha-type">{{ t('registration.fields.idType') }}</label>
              <select id="sha-type" v-model="sha.type" :disabled="shaState === 'code_sent' || shaState === 'verifying'">
                <option v-for="type in IDENTIFICATION_TYPES" :key="type" :value="type">{{ t(`registration.idTypes.${type}`) }}</option>
              </select>
            </div>
            <div class="field">
              <label for="sha-number">{{ t('registration.fields.idNumber') }}</label>
              <input id="sha-number" v-model="sha.number" maxlength="30" autocomplete="off" :disabled="shaState === 'code_sent' || shaState === 'verifying'" />
            </div>
            <div v-if="shaState === 'code_sent' || shaState === 'verifying'" class="field">
              <label for="sha-otp">{{ t('registration.fields.otp') }}</label>
              <input id="sha-otp" v-model="sha.otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" />
              <p class="hint">{{ t('registration.codeSent', { phone: maskedPhone ?? '' }) }}</p>
            </div>
            <div class="buttons wide">
              <button v-if="shaState === 'code_sent' || shaState === 'verifying'" type="submit" :disabled="shaState === 'verifying' || !sha.otp.trim()">
                {{ shaState === 'verifying' ? t('common.saving') : t('registration.verify') }}
              </button>
              <button v-else type="submit" :disabled="shaState === 'sending' || !sha.number.trim()">
                {{ shaState === 'sending' ? t('registration.sending') : t('registration.sendCode') }}
              </button>
              <button v-if="shaState === 'code_sent'" type="button" class="secondary" @click="shaState = 'idle'">{{ t('registration.startAgain') }}</button>
              <button type="button" class="secondary" @click="registerManually">{{ t('registration.withoutSha') }}</button>
            </div>
          </form>

          <div v-if="shaState === 'not_found'" class="warning" role="alert">
            <p>{{ t('registration.sha.notFound') }}</p>
            <button type="button" @click="registerManually">{{ t('registration.registerManually') }}</button>
          </div>
          <div v-else-if="shaState === 'unavailable'" class="warning" role="alert">
            <p>{{ t('registration.sha.unavailable') }}</p>
            <button type="button" @click="registerManually">{{ t('registration.registerManually') }}</button>
          </div>
          <ApiErrorMessage v-else-if="shaError" :error="shaError">
            <p v-if="shaState === 'code_sent'">{{ t('registration.sha.codeRejected') }}</p>
          </ApiErrorMessage>

          <div v-if="shaState === 'existing' && existing" class="warning" role="alert">
            <p>{{ t('registration.sha.existing', { number: existing.patient_no, name: existing.full_name }) }}</p>
            <div class="buttons">
              <RouterLink :to="{ name: 'patient', params: { id: existing.id } }" target="_blank">{{ t('registration.openRecordNewTab') }}</RouterLink>
              <button v-if="canMerge" type="button" @click="askMerge(existing)">{{ t('registration.samePerson') }}</button>
            </div>
          </div>

          <div v-if="shaState === 'verified' && verified" class="sha-card">
            <p class="sha-title">
              <StatusBadge :label="t('registration.fromSha')" tone="success" />
              {{ shaFullName(verified.member) }}
            </p>
            <dl class="definition-list">
              <dt>{{ t('registration.fields.crNumber') }}</dt>
              <dd class="mono">{{ verified.member.cr_number }}</dd>
              <dt>{{ t('patients.fields.gender') }}</dt>
              <dd>{{ verified.member.gender ? t(`patients.gender.${verified.member.gender}`) : t('common.none') }}</dd>
              <dt>{{ t('patients.fields.dateOfBirth') }}</dt>
              <dd>{{ formatDate(verified.member.date_of_birth) ?? t('common.none') }}</dd>
              <dt>{{ t('registration.fields.idNumber') }}</dt>
              <dd>{{ t(`registration.idTypes.${verified.member.identification.type}`) }} · {{ verified.member.identification.number }}</dd>
              <dt>{{ t('patients.fields.phone') }}</dt>
              <dd>{{ formatKenyanPhone(verified.member.phone) ?? t('common.none') }}</dd>
              <dt>{{ t('registration.fields.county') }}</dt>
              <dd>{{ [verified.member.county, verified.member.sub_county].filter(Boolean).join(', ') || t('common.none') }}</dd>
              <dt>{{ t('registration.fields.membership') }}</dt>
              <dd>
                <StatusBadge
                  :label="`${verified.member.membership.scheme ?? 'SHA'} · ${verified.member.membership.status}`"
                  :tone="membershipActive ? 'success' : 'warning'"
                />
              </dd>
            </dl>
            <p v-if="!membershipActive" class="warning">{{ t('registration.sha.inactive') }}</p>
            <p class="hint">{{ t('registration.sha.confirmWithPatient', { time: formatDateTime(verified.valid_until) ?? '' }) }}</p>
            <div class="buttons">
              <button type="button" @click="useSha">{{ t('registration.sha.useDetails') }}</button>
              <button type="button" class="secondary" @click="registerManually">{{ t('registration.sha.wrongDetails') }}</button>
            </div>
          </div>
        </section>

        <!-- 3. Register -->
        <form v-if="step === 'register'" novalidate aria-labelledby="step-register" @submit.prevent="submit">
          <h2 id="step-register">{{ t('registration.steps.register') }}</h2>
          <p>
            <StatusBadge v-if="method === 'sha'" :label="t('registration.verifiedSha')" tone="success" />
            <StatusBadge v-else :label="t('registration.unverified')" tone="warning" />
          </p>

          <fieldset v-if="method === 'manual'">
            <legend>{{ t('patients.sections.identity') }}</legend>
            <div class="grid">
              <div v-for="field in (['first_name', 'last_name', 'other_names'] as const)" :key="field" class="field">
                <label :for="`kyc-${field}`">{{ t(`registration.fields.${field}`) }}{{ field !== 'other_names' ? ' *' : '' }}</label>
                <input :id="`kyc-${field}`" v-model="form[field]" maxlength="120" autocomplete="off" :aria-invalid="fieldError(field) ? 'true' : 'false'" />
                <p v-if="fieldError(field)" class="field-error">{{ fieldError(field) }}</p>
              </div>
              <div class="field">
                <label for="kyc-gender">{{ t('patients.fields.gender') }} *</label>
                <select id="kyc-gender" v-model="form.gender" :aria-invalid="fieldError('gender') ? 'true' : 'false'">
                  <option value="">{{ t('patients.genderNotRecorded') }}</option>
                  <option v-for="g in ['male', 'female', 'other']" :key="g" :value="g">{{ t(`patients.gender.${g}`) }}</option>
                </select>
                <p v-if="fieldError('gender')" class="field-error">{{ fieldError('gender') }}</p>
              </div>
              <div class="field">
                <label for="kyc-dob">{{ t('patients.fields.dateOfBirth') }} *</label>
                <input id="kyc-dob" v-model="form.date_of_birth" type="date" :max="today" :aria-invalid="fieldError('date_of_birth') ? 'true' : 'false'" />
                <p v-if="fieldError('date_of_birth')" class="field-error">{{ fieldError('date_of_birth') }}</p>
              </div>
              <div class="field">
                <label for="kyc-id-type">{{ t('registration.fields.idType') }}{{ idRequired ? ' *' : '' }}</label>
                <select id="kyc-id-type" v-model="form.identification_type" :aria-invalid="fieldError('identification_type') ? 'true' : 'false'">
                  <option value="">{{ t('registration.noId') }}</option>
                  <option v-for="type in IDENTIFICATION_TYPES" :key="type" :value="type">{{ t(`registration.idTypes.${type}`) }}</option>
                </select>
                <p v-if="fieldError('identification_type')" class="field-error">{{ fieldError('identification_type') }}</p>
              </div>
              <div class="field">
                <label for="kyc-id-number">{{ t('registration.fields.idNumber') }}{{ idRequired ? ' *' : '' }}</label>
                <input id="kyc-id-number" v-model="form.identification_number" maxlength="30" autocomplete="off" :aria-invalid="fieldError('identification_number') ? 'true' : 'false'" />
                <p v-if="fieldError('identification_number')" class="field-error">{{ fieldError('identification_number') }}</p>
                <p v-else class="hint">{{ t('registration.idHint') }}</p>
              </div>
              <div class="field">
                <label for="kyc-county">{{ t('registration.fields.county') }} *</label>
                <input id="kyc-county" v-model="form.county" maxlength="80" :aria-invalid="fieldError('county') ? 'true' : 'false'" />
                <p v-if="fieldError('county')" class="field-error">{{ fieldError('county') }}</p>
              </div>
              <div class="field">
                <label for="kyc-sub-county">{{ t('registration.fields.subCounty') }}</label>
                <input id="kyc-sub-county" v-model="form.sub_county" maxlength="80" />
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend>{{ t('patients.sections.contact') }}</legend>
            <div class="grid">
              <div class="field">
                <label for="kyc-phone">{{ t('patients.fields.phone') }}{{ method === 'manual' ? ' *' : '' }}</label>
                <input id="kyc-phone" v-model="form.phone" type="tel" inputmode="tel" autocomplete="off" :aria-invalid="fieldError('phone') ? 'true' : 'false'" />
                <p v-if="fieldError('phone')" class="field-error">{{ fieldError('phone') }}</p>
              </div>
              <div class="field">
                <label for="kyc-email">{{ t('patients.fields.email') }}</label>
                <input id="kyc-email" v-model="form.email" type="email" autocomplete="off" />
              </div>
              <div class="field">
                <label for="kyc-occupation">{{ t('registration.fields.occupation') }}</label>
                <input id="kyc-occupation" v-model="form.occupation" maxlength="100" />
              </div>
              <div class="field">
                <label for="kyc-marital">{{ t('registration.fields.maritalStatus') }}</label>
                <select id="kyc-marital" v-model="form.marital_status">
                  <option value="">{{ t('patients.genderNotRecorded') }}</option>
                  <option v-for="m in MARITAL_STATUSES" :key="m" :value="m">{{ t(`registration.marital.${m}`) }}</option>
                </select>
              </div>
              <div class="field wide">
                <label for="kyc-address">{{ t('patients.fields.address') }}</label>
                <textarea id="kyc-address" v-model="form.address" rows="2" maxlength="500" />
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend>{{ t('patients.sections.nextOfKin') }}</legend>
            <div class="grid">
              <div class="field">
                <label for="kyc-kin-name">{{ t('patients.fields.nextOfKinName') }} *</label>
                <input id="kyc-kin-name" v-model="form.next_of_kin_name" maxlength="150" autocomplete="off" :aria-invalid="fieldError('next_of_kin_name') ? 'true' : 'false'" />
                <p v-if="fieldError('next_of_kin_name')" class="field-error">{{ fieldError('next_of_kin_name') }}</p>
              </div>
              <div class="field">
                <label for="kyc-kin-phone">{{ t('patients.fields.nextOfKinPhone') }} *</label>
                <input id="kyc-kin-phone" v-model="form.next_of_kin_phone" type="tel" inputmode="tel" autocomplete="off" :aria-invalid="fieldError('next_of_kin_phone') ? 'true' : 'false'" />
                <p v-if="fieldError('next_of_kin_phone')" class="field-error">{{ fieldError('next_of_kin_phone') }}</p>
              </div>
              <div class="field">
                <label for="kyc-kin-rel">{{ t('patients.fields.nextOfKinRelationship') }}</label>
                <input id="kyc-kin-rel" v-model="form.next_of_kin_relationship" maxlength="50" autocomplete="off" />
              </div>
            </div>
          </fieldset>

          <ApiErrorMessage v-if="saveError" :error="saveError" />
          <div class="buttons">
            <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('registration.submit') }}</button>
            <button type="button" class="secondary" :disabled="saving" @click="step = 'sha'">{{ t('registration.backToSha') }}</button>
          </div>
        </form>
      </template>
    </template>
  </section>
</template>

<style scoped>
.registration {
  max-width: 62rem;
}

.steps {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  list-style: none;
  margin: 0 0 var(--space-4);
  padding: 0;
}

.steps li {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border-radius: 999px;
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
  font-weight: 600;
}

.steps li.current {
  background: var(--color-brand);
  color: var(--color-brand-contrast);
}

.step-no {
  display: inline-grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  border-radius: 50%;
  background: var(--color-accent);
  color: var(--color-accent-contrast);
  font-size: 0.8125rem;
}

h2 {
  font-size: 1.125rem;
}

.matches {
  list-style: none;
  margin: 0 0 var(--space-3);
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(22rem, 1fr));
  gap: var(--space-3);
}

.match {
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-left: 6px solid var(--color-warning);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.match.strong {
  border-left-color: var(--color-alert);
}

.match-head {
  display: flex;
  gap: var(--space-3);
  align-items: center;
}

.match-head p {
  margin: 0;
}

.match-name {
  font-weight: 700;
}

.score {
  display: grid;
  place-items: center;
  flex: none;
  width: 3rem;
  height: 3rem;
  border-radius: 50%;
  background: var(--color-warning-surface);
  color: var(--color-warning);
  font-size: 1.125rem;
  font-weight: 800;
}

.match.strong .score {
  background: var(--color-alert-surface);
  color: var(--color-alert);
}

.reasons {
  margin: var(--space-2) 0;
  padding-left: var(--space-4);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: 0 var(--space-4);
}

.grid .wide {
  grid-column: 1 / -1;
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

.confirm-panel {
  margin: var(--space-3) 0;
  padding: var(--space-3);
  border: 2px solid var(--color-alert);
  border-radius: var(--radius);
  background: var(--color-alert-surface);
}

.confirm-title {
  margin: 0 0 var(--space-2);
  font-weight: 700;
}

.sha-card {
  margin-top: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-success);
  border-radius: var(--radius);
  background: var(--color-success-surface);
}

.sha-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 1.125rem;
  font-weight: 700;
}

.step-buttons {
  margin-top: var(--space-3);
}

.mono {
  font-variant-numeric: tabular-nums;
}

.muted {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}
</style>
