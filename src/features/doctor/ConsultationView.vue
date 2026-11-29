<script setup lang="ts">
/**
 * Consultation (backend docs/consultations.md). The mobile Take Notes app
 * records audio; here the doctor can confirm consent, type notes, stop the
 * session, review and edit the AI draft, sign, order lab tests and prescribe.
 * AI notes are a proposal until the doctor signs (CLAUDE.md rule 2). Every
 * button comes from `allowed_actions`.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { ApiError } from '@/api/client'
import {
  addTranscript,
  confirmConsent,
  getConsultation,
  runSessionAction,
  saveNotes,
  signConsultation,
  type Consultation,
  type ConsultationNotes,
  type SessionAction,
} from '@/api/consultations'
import { listVisitPrescriptions, type Prescription } from '@/api/pharmacy'
import { listPatientVisits, type Visit } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import {
  formToNotes,
  hasProblems,
  isLive,
  notesToForm,
  readyToSign,
  validateNotes,
  type NotesForm,
  type NotesProblems,
} from '@/domain/consultation'
import { prescriptionTone } from '@/domain/pharmacy'
import { priorityTone } from '@/domain/triage'
import PatientLabSection from '@/features/lab/PatientLabSection.vue'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import NotesEditor from './NotesEditor.vue'
import PrescribeForm from './PrescribeForm.vue'

const POLL_MS = 3000

const route = useRoute()
const auth = useAuthStore()

const consultation = ref<Consultation | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const actionError = ref<unknown>(null)
const notice = ref<string | null>(null)
const busy = ref(false)

const language = ref('en-KE')
const typed = ref('')
const form = ref<NotesForm>(notesToForm(null))
const savedSnapshot = ref('')
const problems = ref<NotesProblems>({ diagnoses: [], medications: [], icd10: [] })
const signProblem = ref(false)
const completeAppointment = ref(true)

const activeVisit = ref<Visit | null>(null)
const prescriptions = ref<Prescription[]>([])
const prescribing = ref(false)

const id = computed(() => String(route.params.id))
const status = computed(() => consultation.value?.status ?? '')
const can = (action: string) => consultation.value?.allowed_actions.includes(action) ?? false
const editable = computed(() => can('edit_notes'))
const finalNotes = computed<ConsultationNotes | null>(() => consultation.value?.final_notes ?? null)
const aiNotes = computed(() => consultation.value?.draft_notes ?? null)
const dirty = computed(() => editable.value && JSON.stringify(form.value) !== savedSnapshot.value)
const canPrescribe = computed(() => auth.can('prescriptions.create') && Boolean(activeVisit.value))
const diagnosisNote = computed(() =>
  form.value.diagnoses.map((d) => d.description.trim()).filter(Boolean).join('; '),
)

useUnsavedChangesGuard(() => dirty.value)

let pollTimer: ReturnType<typeof setTimeout> | undefined

function adopt(next: Consultation, resetForm: boolean): void {
  consultation.value = next
  language.value = next.language || 'en-KE'
  if (resetForm) {
    form.value = notesToForm(next.draft_notes)
    savedSnapshot.value = JSON.stringify(form.value)
    problems.value = { diagnoses: [], medications: [], icd10: [] }
  }
  schedulePoll()
}

function schedulePoll(): void {
  clearTimeout(pollTimer)
  if (consultation.value?.status === 'processing') pollTimer = setTimeout(() => void refresh(), POLL_MS)
}

async function loadSide(next: Consultation): Promise<void> {
  if (!next.patient || !auth.can('visits.view')) return
  try {
    activeVisit.value = (await listPatientVisits(next.patient.id)).find((v) => v.status === 'active') ?? null
    if (activeVisit.value && auth.can('prescriptions.view')) {
      prescriptions.value = await listVisitPrescriptions(activeVisit.value.id)
    }
  } catch {
    // The orders panels say there's no open visit; the consultation still works.
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const next = await getConsultation(id.value)
    adopt(next, true)
    void loadSide(next)
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

/** Poll while Claude drafts; keep unsaved edits unless the draft just arrived. */
async function refresh(): Promise<void> {
  const wasProcessing = consultation.value?.status === 'processing'
  try {
    const next = await getConsultation(id.value)
    adopt(next, wasProcessing || !dirty.value)
  } catch (err) {
    actionError.value = err
  }
}

async function act(run: () => Promise<Consultation>, message?: string, resetForm = false): Promise<void> {
  if (busy.value) return
  busy.value = true
  actionError.value = null
  notice.value = null
  try {
    adopt(await run(), resetForm)
    if (message) notice.value = message
  } catch (err) {
    actionError.value = err
  } finally {
    busy.value = false
  }
}

function session(action: SessionAction): Promise<void> {
  const reset = action === 'stop' || action === 'draft'
  return act(() => runSessionAction(id.value, action), t(`doctor.consultation.done.${action}`), reset)
}

function consent(): Promise<void> {
  return act(() => confirmConsent(id.value, language.value), t('doctor.consultation.done.consent'))
}

async function addNote(): Promise<void> {
  const text = typed.value.trim()
  if (!text || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    await addTranscript(id.value, text)
    typed.value = ''
    adopt(await getConsultation(id.value), false)
  } catch (err) {
    actionError.value = err
  } finally {
    busy.value = false
  }
}

function regenerate(): Promise<void> | undefined {
  if (dirty.value && !window.confirm(t('doctor.consultation.regenerateConfirm'))) return
  return session('draft')
}

async function save(): Promise<boolean> {
  problems.value = validateNotes(form.value)
  if (hasProblems(problems.value)) return false
  if (busy.value) return false
  busy.value = true
  actionError.value = null
  try {
    adopt(await saveNotes(id.value, formToNotes(form.value)), true)
    notice.value = t('doctor.consultation.done.saved')
    return true
  } catch (err) {
    actionError.value = err
    return false
  } finally {
    busy.value = false
  }
}

async function sign(): Promise<void> {
  signProblem.value = !readyToSign(form.value)
  if (signProblem.value) return
  if (!window.confirm(t('doctor.consultation.signConfirm'))) return
  if (dirty.value && !(await save())) return
  await act(() => signConsultation(id.value, completeAppointment.value), t('doctor.consultation.done.signed'), true)
}

function onPrescribed(prescription: Prescription): void {
  prescribing.value = false
  notice.value = t('doctor.prescribe.sent', { no: prescription.prescription_no })
  prescriptions.value = [prescription, ...prescriptions.value]
}

watch(id, load)
onMounted(load)
onBeforeUnmount(() => clearTimeout(pollTimer))

const vitals = computed(() => consultation.value?.context?.latest_vitals ?? null)
const triage = computed(() => consultation.value?.context?.triage ?? null)
const isForbidden = computed(() => error.value instanceof ApiError && error.value.kind === 'forbidden')
</script>

<template>
  <section class="consultation">
    <RouterLink class="back-link" :to="{ name: 'doctor-queue' }">{{ t('doctor.consultation.back') }}</RouterLink>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <p v-if="isForbidden">{{ t('doctor.consultation.forbidden') }}</p>
      <button v-else type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="consultation">
      <PatientBanner v-if="consultation.patient" :patient="consultation.patient" />

      <div class="page-head">
        <div>
          <h1 class="page-title">{{ t('doctor.consultation.heading') }}</h1>
          <p class="page-intro">
            {{ consultation.practitioner?.name }}
            <span v-if="consultation.context?.visit_no"> · {{ consultation.context.visit_no }}</span>
            · {{ formatDateTime(consultation.started_at) }}
          </p>
        </div>
        <StatusBadge :label="t(`doctor.consultation.status.${status}`)" :tone="status === 'signed' ? 'success' : status === 'failed' ? 'alert' : 'warning'" />
      </div>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <ApiErrorMessage v-if="actionError" :error="actionError" />

      <!-- Context: triage and latest vitals -->
      <div v-if="triage || vitals" class="card context">
        <div v-if="triage" class="triage">
          <StatusBadge v-if="triage.priority" :label="t(`triage.priority.${triage.priority}`)" :tone="priorityTone(triage.priority)" />
          <StatusBadge v-if="triage.early_warning_score !== null" :label="t('triage.news', { score: triage.early_warning_score })" />
          <span v-if="triage.chief_complaint" class="complaint">{{ triage.chief_complaint }}</span>
        </div>
        <ul v-if="triage?.flags.length" class="flags" role="list">
          <li v-for="(flag, i) in triage.flags" :key="i" :class="flag.severity">{{ flag.message }}</li>
        </ul>
        <dl v-if="vitals" class="vitals">
          <div v-if="vitals.temperature_c !== null"><dt>{{ t('doctor.consultation.vitals.temperature') }}</dt><dd>{{ vitals.temperature_c }} °C</dd></div>
          <div v-if="vitals.pulse_bpm !== null"><dt>{{ t('doctor.consultation.vitals.pulse') }}</dt><dd>{{ vitals.pulse_bpm }}</dd></div>
          <div v-if="vitals.blood_pressure"><dt>{{ t('doctor.consultation.vitals.bp') }}</dt><dd>{{ vitals.blood_pressure.display }}</dd></div>
          <div v-if="vitals.respiratory_rate !== null"><dt>{{ t('doctor.consultation.vitals.rr') }}</dt><dd>{{ vitals.respiratory_rate }}</dd></div>
          <div v-if="vitals.spo2 !== null"><dt>{{ t('doctor.consultation.vitals.spo2') }}</dt><dd>{{ vitals.spo2 }}%</dd></div>
          <div v-if="vitals.weight_kg !== null"><dt>{{ t('doctor.consultation.vitals.weight') }}</dt><dd>{{ vitals.weight_kg }} kg</dd></div>
        </dl>
      </div>

      <!-- Live session -->
      <div v-if="isLive(status)" class="card session">
        <h2>{{ t('doctor.consultation.sessionHeading') }}</h2>
        <p class="hint">{{ t('doctor.consultation.sessionHint') }}</p>

        <template v-if="can('confirm_consent')">
          <p><strong>{{ t('doctor.consultation.consentQuestion') }}</strong></p>
          <p class="hint">{{ t('doctor.consultation.consentPrivacy') }}</p>
          <div class="buttons">
            <label class="field inline">
              <span>{{ t('doctor.consultation.language') }}</span>
              <select v-model="language">
                <option value="en-KE">{{ t('app.languages.en') }}</option>
                <option value="sw-KE">{{ t('app.languages.sw') }}</option>
              </select>
            </label>
            <button type="button" :disabled="busy" @click="consent">{{ t('doctor.consultation.consentYes') }}</button>
          </div>
        </template>

        <div v-if="consultation.transcript?.segments.length" class="transcript" aria-live="polite">
          <h3>{{ t('doctor.consultation.transcript') }}</h3>
          <p v-for="segment in consultation.transcript.segments" :key="segment.sequence">{{ segment.text }}</p>
        </div>

        <form v-if="can('add_text')" class="add-text" @submit.prevent="addNote">
          <div class="field">
            <label for="cs-typed">{{ t('doctor.consultation.typeNote') }}</label>
            <textarea id="cs-typed" v-model="typed" rows="3" maxlength="5000"></textarea>
          </div>
          <button type="submit" class="secondary" :disabled="busy || !typed.trim()">{{ t('doctor.consultation.addNote') }}</button>
        </form>

        <div class="buttons">
          <button v-if="can('pause')" type="button" class="secondary" :disabled="busy" @click="session('pause')">{{ t('doctor.consultation.pause') }}</button>
          <button v-if="can('resume')" type="button" class="secondary" :disabled="busy" @click="session('resume')">{{ t('doctor.consultation.resume') }}</button>
          <button v-if="can('generate_draft')" type="button" class="secondary" :disabled="busy" @click="session('draft')">{{ t('doctor.consultation.draftNow') }}</button>
          <button v-if="can('stop')" type="button" :disabled="busy" @click="session('stop')">{{ t('doctor.consultation.stop') }}</button>
        </div>
      </div>

      <!-- Claude is drafting -->
      <div v-if="status === 'processing'" class="card" role="status" aria-live="polite">
        <p><strong>{{ t('doctor.consultation.processing') }}</strong></p>
        <p class="hint">{{ t('doctor.consultation.processingHint') }}</p>
      </div>

      <!-- Review and sign -->
      <div v-if="editable" class="card review">
        <div class="review-head">
          <h2>{{ t('doctor.notes.heading') }}</h2>
          <StatusBadge v-if="consultation.ai.model" :label="t('doctor.notes.aiDraft')" tone="warning" />
        </div>
        <p v-if="status === 'failed' && consultation.ai.error" class="warning" role="alert">
          {{ t('doctor.notes.aiFailed') }} {{ consultation.ai.error }}
        </p>
        <p v-if="consultation.ai.model" class="hint">{{ t('doctor.notes.aiHint') }}</p>

        <div v-if="aiNotes?.red_flags?.length" class="alert-box red-flags" role="alert">
          <h3>{{ t('doctor.notes.redFlags') }}</h3>
          <ul><li v-for="(f, i) in aiNotes.red_flags" :key="i">{{ f }}</li></ul>
        </div>
        <div v-if="aiNotes?.missing_information?.length" class="warning missing">
          <h3>{{ t('doctor.notes.missing') }}</h3>
          <ul><li v-for="(m, i) in aiNotes.missing_information" :key="i">{{ m }}</li></ul>
        </div>

        <NotesEditor v-model="form" :problems="problems" :disabled="busy" />

        <p v-if="signProblem" class="field-error" role="alert">{{ t('doctor.notes.errors.sign') }}</p>
        <label class="checkbox">
          <input v-model="completeAppointment" type="checkbox" />
          <span>{{ t('doctor.notes.completeAppointment') }}</span>
        </label>
        <div class="buttons">
          <button type="button" class="secondary" :disabled="busy || !dirty" @click="save">{{ t('doctor.notes.save') }}</button>
          <button v-if="can('generate_draft')" type="button" class="secondary" :disabled="busy" @click="regenerate">
            {{ t('doctor.notes.regenerate') }}
          </button>
          <button v-if="can('sign')" type="button" :disabled="busy" @click="sign">{{ t('doctor.notes.sign') }}</button>
        </div>
      </div>

      <!-- Signed (read-only) -->
      <div v-if="status === 'signed' && finalNotes" class="card signed">
        <h2>{{ t('doctor.notes.signedHeading') }}</h2>
        <p class="hint">{{ t('doctor.notes.signedBy', { name: consultation.signed?.by ?? '', time: formatDateTime(consultation.signed?.at) ?? '' }) }}</p>
        <dl class="final">
          <template v-for="field in ['chief_complaint', 'history_of_present_illness', 'examination', 'assessment', 'plan', 'follow_up', 'patient_advice'] as const" :key="field">
            <div v-if="finalNotes[field]">
              <dt>{{ t(`doctor.notes.fields.${field}`) }}</dt>
              <dd>{{ finalNotes[field] }}</dd>
            </div>
          </template>
          <div v-if="finalNotes.diagnoses.length">
            <dt>{{ t('doctor.notes.fields.diagnoses') }}</dt>
            <dd>
              <ul>
                <li v-for="(d, i) in finalNotes.diagnoses" :key="i">
                  {{ d.description }}<span v-if="d.icd10"> ({{ d.icd10 }})</span> · {{ t(`doctor.notes.certainties.${d.certainty}`) }}
                </li>
              </ul>
            </dd>
          </div>
          <div v-if="finalNotes.medications.length">
            <dt>{{ t('doctor.notes.fields.medications') }}</dt>
            <dd>
              <ul>
                <li v-for="(m, i) in finalNotes.medications" :key="i">
                  {{ [m.name, m.dose, m.route, m.frequency, m.duration].filter(Boolean).join(' · ') }}
                </li>
              </ul>
            </dd>
          </div>
          <div v-if="finalNotes.investigations.length">
            <dt>{{ t('doctor.notes.fields.investigations') }}</dt>
            <dd>{{ finalNotes.investigations.join(', ') }}</dd>
          </div>
        </dl>
      </div>

      <!-- Orders: lab and prescriptions -->
      <PatientLabSection v-if="consultation.patient" :patient-id="consultation.patient.id" :consultation-id="consultation.id" />

      <section class="card prescriptions" aria-labelledby="cs-rx">
        <div class="review-head">
          <h2 id="cs-rx">{{ t('doctor.prescribe.sectionTitle') }}</h2>
          <button v-if="canPrescribe && !prescribing" type="button" @click="prescribing = true; notice = null">
            {{ t('doctor.prescribe.open') }}
          </button>
        </div>
        <p v-if="auth.can('prescriptions.create') && !activeVisit" class="hint">{{ t('doctor.prescribe.noVisit') }}</p>
        <PrescribeForm
          v-if="prescribing && activeVisit"
          :visit-id="activeVisit.id"
          :consultation-id="consultation.id"
          :diagnosis-note="diagnosisNote"
          @done="onPrescribed"
          @cancel="prescribing = false"
        />
        <p v-if="!prescriptions.length" class="hint">{{ t('doctor.prescribe.none') }}</p>
        <ul v-else class="rx-list" role="list">
          <li v-for="rx in prescriptions" :key="rx.id">
            <strong>{{ rx.prescription_no }}</strong>
            <StatusBadge :label="t(`pharmacy.status.${rx.status}`)" :tone="prescriptionTone(rx.status)" />
            <span class="muted">{{ rx.items.map((i) => i.drug_name).join(', ') }}</span>
          </li>
        </ul>
      </section>
    </template>
  </section>
</template>

<style scoped>
.consultation {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.card h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.context .triage {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.complaint {
  font-weight: 650;
}

.flags {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-4);
  color: var(--color-warning);
}

.flags .critical {
  color: var(--color-alert);
  font-weight: 700;
}

.vitals,
.final {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: var(--space-2) var(--space-3);
  margin: var(--space-3) 0 0;
}

.final {
  grid-template-columns: 1fr;
}

dt {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-weight: 650;
}

dd {
  margin: 0;
  white-space: pre-wrap;
}

.transcript {
  max-height: 16rem;
  overflow-y: auto;
  margin: var(--space-3) 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface-muted);
}

.transcript h3 {
  margin: 0 0 var(--space-1);
  font-size: var(--font-size-sm);
}

.transcript p {
  margin: 0 0 var(--space-1);
}

.field.inline {
  flex-direction: row;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
}

.review-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.alert-box {
  margin: var(--space-3) 0;
  padding: var(--space-3) var(--space-4);
  border-left: 4px solid var(--color-alert);
  border-radius: var(--radius);
  background: var(--color-alert-surface);
}

.alert-box h3,
.missing h3 {
  margin: 0 0 var(--space-1);
  font-size: var(--font-size-base);
}

.alert-box ul,
.missing ul {
  margin: 0;
  padding-left: var(--space-4);
}

.rx-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.rx-list li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
</style>
