<script setup lang="ts">
/**
 * One appointment: patient banner, details, timeline and its actions.
 * Buttons are exactly the API's `allowed_actions` (supported subset).
 * Reject and cancel need a reason; approve, complete and no-show take an optional note.
 */
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { getAppointment, rescheduleAppointment, runAppointmentAction, type Appointment } from '@/api/appointments'
import { ApiError } from '@/api/client'
import { listPractitioners, type Practitioner } from '@/api/scheduling'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import AppointmentStatusBadge from '@/components/AppointmentStatusBadge.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import AppointmentFeePanel from '@/features/billing/AppointmentFeePanel.vue'
import SlotPicker from '@/components/SlotPicker.vue'
import PatientCardSection from '@/components/PatientCardSection.vue'
import type { CardState } from '@/domain/cards'
import { APPOINTMENT_ACTIONS, needsRegistration, needsTriage, supportedActions, unsupportedActions } from '@/domain/appointments'
import { useOpenTriage } from '@/composables/useOpenTriage'
import { formatKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDate, formatDateTime, formatTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const { openTriage, opening, openError, noVisit } = useOpenTriage()

const appointment = ref<Appointment | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)

const pending = ref<string | null>(null)
const reason = ref('')
const note = ref('')
const reasonError = ref(false)
const saving = ref(false)
const actionError = ref<unknown>(null)
const notice = ref<string | null>(null)

// Reschedule: a new slot from the same department, same doctor unless changed.
const newSlot = ref<string | null>(null)
const newPractitioner = ref('')
const practitioners = ref<Practitioner[]>([])
const slotError = ref(false)
const slotTaken = ref(false)
const reloadKey = ref(0)

const actions = computed(() => supportedActions(appointment.value?.allowed_actions ?? []))
const notYetSupported = computed(() => unsupportedActions(appointment.value?.allowed_actions ?? []))
const spec = computed(() => (pending.value ? APPOINTMENT_ACTIONS[pending.value] : null))
const card = ref<{ code: string; state: CardState } | null>(null)
const visitOpen = computed(() => ['checked_in', 'in_progress'].includes(appointment.value?.status.value ?? ''))
const timeline = computed(() => [...(appointment.value?.timeline ?? [])].reverse())

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    appointment.value = await getAppointment(props.id)
  } catch (err) {
    loadError.value = err
    appointment.value = null
  } finally {
    loading.value = false
  }
}

watch(() => props.id, load, { immediate: true })

function choose(action: string): void {
  pending.value = action
  reason.value = ''
  note.value = ''
  reasonError.value = false
  actionError.value = null
  notice.value = null
  slotError.value = false
  slotTaken.value = false
  newSlot.value = null
  if (APPOINTMENT_ACTIONS[action]?.needsSlot) void prepareReschedule()
}

async function prepareReschedule(): Promise<void> {
  const current = appointment.value
  newPractitioner.value = current?.practitioner?.id ?? ''
  practitioners.value = []
  if (!current?.department || !auth.can('departments.view')) return
  try {
    practitioners.value = await listPractitioners(current.department.slug)
  } catch {
    // Without the list, staff can still move the time with the same doctor.
  }
}

async function confirmReschedule(current: Appointment): Promise<void> {
  if (!newSlot.value) {
    slotError.value = true
    return
  }
  saving.value = true
  actionError.value = null
  try {
    const changedDoctor = newPractitioner.value && newPractitioner.value !== current.practitioner?.id
    appointment.value = await rescheduleAppointment(current.id, {
      start_at: newSlot.value,
      ...(changedDoctor ? { practitioner: newPractitioner.value } : {}),
      ...(reason.value.trim() ? { reason: reason.value.trim() } : {}),
    })
    notice.value = t('reception.done.reschedule', {
      name: current.patient?.full_name ?? '',
      date: formatDate(newSlot.value.slice(0, 10)) ?? '',
      time: formatTime(newSlot.value) ?? '',
    })
    pending.value = null
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'conflict') {
      slotTaken.value = true
      newSlot.value = null
      reloadKey.value++
    } else {
      actionError.value = err
    }
  } finally {
    saving.value = false
  }
}

async function confirm(): Promise<void> {
  const current = appointment.value
  const action = pending.value
  if (!current || !action || saving.value || !spec.value) return
  if (spec.value.needsSlot) return confirmReschedule(current)
  if (spec.value.needsReason && !reason.value.trim()) {
    reasonError.value = true
    return
  }
  saving.value = true
  actionError.value = null
  try {
    appointment.value = await runAppointmentAction(current.id, action, {
      reason: reason.value.trim() || undefined,
      note: note.value.trim() || undefined,
    })
    notice.value =
      action === 'check_in' && appointment.value.queue_number !== null
        ? t('reception.done.checkInQueue', { name: current.patient?.full_name ?? '', queue: appointment.value.queue_number })
        : t(`reception.done.${action}`, { name: current.patient?.full_name ?? '' })
    pending.value = null
  } catch (err) {
    actionError.value = err
    void load()
  } finally {
    saving.value = false
  }
}

function visitTypeLabel(type: { value: string; label: string }): string {
  const key = `appointments.visitType.${type.value}`
  const text = t(key)
  return text === key ? type.label : text
}

function eventLabel(event: string): string {
  const key = `appointments.events.${event}`
  const text = t(key)
  return text === key ? event : text
}

function statusLabel(value: string | null): string {
  if (!value) return ''
  const key = `appointments.status.${value}`
  const text = t(key)
  return text === key ? value : text
}
</script>

<template>
  <section>
    <RouterLink class="back-link" :to="{ name: 'reception' }">{{ t('appointments.backToBoard') }}</RouterLink>

    <p v-if="loading && !appointment" class="state-message" role="status">{{ t('common.loading') }}</p>

    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="appointment">
      <PatientBanner
        v-if="appointment.patient"
        :patient="appointment.patient"
        :token="appointment.queue_number !== null ? t('appointments.queueToken', { n: appointment.queue_number }) : null"
        :card="card"
      />

      <div class="page-head">
        <div>
          <h1 class="page-title">{{ t('appointments.heading') }} {{ appointment.reference }}</h1>
          <p class="page-intro">
            {{ formatDate(appointment.start_at.slice(0, 10)) }}, {{ formatTime(appointment.start_at) }}–{{ formatTime(appointment.end_at) }}
          </p>
        </div>
        <AppointmentStatusBadge :status="appointment.status" />
      </div>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <ApiErrorMessage v-if="actionError" :error="actionError" />

      <div v-if="needsRegistration(appointment.allowed_actions) && appointment.patient" class="warning register-first" role="status">
        <p>{{ t('registration.beforeCheckIn') }}</p>
        <RouterLink
          class="button"
          :to="{ name: 'patient-register', params: { id: appointment.patient.id }, query: { appointment: appointment.id } }"
        >
          {{ t('registration.registerPatient') }}
        </RouterLink>
      </div>

      <div v-if="needsTriage(appointment.allowed_actions) && appointment.patient" class="info triage-next" role="status">
        <p>{{ t('triage.beforeConsultation') }}</p>
        <button type="button" :disabled="opening !== null" @click="openTriage(appointment.patient.id)">{{ t('triage.open') }}</button>
      </div>
      <ApiErrorMessage v-if="openError" :error="openError" />
      <p v-if="noVisit" class="warning" role="alert">{{ t('triage.noOpenVisit') }}</p>

      <div v-if="actions.length" class="actions" role="group" :aria-label="t('appointments.actionsLabel')">
        <button
          v-for="action in actions"
          :key="action"
          type="button"
          :class="{ secondary: APPOINTMENT_ACTIONS[action]?.needsReason || action === 'no_show' }"
          :aria-pressed="pending === action"
          :disabled="saving"
          @click="choose(action)"
        >
          {{ t(`appointments.actions.${action}`) }}
        </button>
      </div>
      <p v-if="notYetSupported.length" class="hint">{{ t('appointments.notYetHere') }}</p>

      <form v-if="pending && spec" class="confirm-panel" @submit.prevent="confirm">
        <p class="confirm-title">{{ t(`appointments.confirm.${pending}`) }}</p>
        <div v-if="spec.needsReason" class="field">
          <label for="action-reason">{{ t('appointments.reason') }} *</label>
          <textarea
            id="action-reason"
            v-model="reason"
            rows="2"
            maxlength="500"
            :aria-invalid="reasonError ? 'true' : 'false'"
            :aria-describedby="reasonError ? 'action-reason-error' : undefined"
          />
          <p v-if="reasonError" id="action-reason-error" class="field-error">{{ t('appointments.reasonRequired') }}</p>
        </div>
        <div v-else-if="spec.allowsNote" class="field">
          <label for="action-note">{{ t('appointments.note') }}</label>
          <textarea id="action-note" v-model="note" rows="2" maxlength="1000" />
        </div>
        <template v-else-if="spec.needsSlot">
          <div v-if="practitioners.length" class="field">
            <label for="reschedule-practitioner">{{ t('appointments.fields.practitioner') }}</label>
            <select id="reschedule-practitioner" v-model="newPractitioner">
              <option v-for="doc in practitioners" :key="doc.id" :value="doc.id">{{ doc.name }}</option>
            </select>
          </div>
          <div v-if="slotTaken" class="warning" role="alert">{{ t('booking.slotTaken') }}</div>
          <SlotPicker v-model="newSlot" :practitioner="newPractitioner || undefined" :department="appointment.department?.slug" :reload-key="reloadKey" />
          <p v-if="slotError" class="field-error">{{ t('booking.missing.slot') }}</p>
          <div class="field">
            <label for="reschedule-reason">{{ t('appointments.rescheduleReason') }}</label>
            <textarea id="reschedule-reason" v-model="reason" rows="2" maxlength="500" />
          </div>
        </template>
        <div class="confirm-buttons">
          <button type="submit" :class="{ danger: spec.needsReason }" :disabled="saving">
            {{ saving ? t('common.saving') : t(`appointments.actions.${pending}`) }}
          </button>
          <button type="button" class="secondary" :disabled="saving" @click="pending = null">{{ t('common.cancel') }}</button>
        </div>
      </form>

      <PatientCardSection
        v-if="visitOpen && appointment.patient && auth.can('visits.view')"
        :key="appointment.status.value"
        :patient-id="appointment.patient.id"
        :patient-name="appointment.patient.full_name"
        @card="card = $event"
      />

      <div class="sections">
        <section aria-labelledby="booking-heading">
          <h2 id="booking-heading">{{ t('appointments.sections.booking') }}</h2>
          <dl class="definition-list">
            <dt>{{ t('appointments.fields.department') }}</dt>
            <dd>{{ appointment.department?.name ?? t('common.none') }}</dd>
            <dt>{{ t('appointments.fields.practitioner') }}</dt>
            <dd>{{ appointment.practitioner?.name ?? t('common.none') }}</dd>
            <dt>{{ t('appointments.fields.visitType') }}</dt>
            <dd>{{ visitTypeLabel(appointment.visit_type) }}</dd>
            <dt>{{ t('appointments.fields.channel') }}</dt>
            <dd>{{ t(`appointments.channel.${appointment.channel}`) }}</dd>
            <dt>{{ t('appointments.fields.reason') }}</dt>
            <dd>{{ appointment.reason ?? t('common.none') }}</dd>
            <template v-if="appointment.staff_notes !== undefined">
              <dt>{{ t('appointments.fields.staffNotes') }}</dt>
              <dd>{{ appointment.staff_notes ?? t('common.none') }}</dd>
            </template>
          </dl>
        </section>

        <section aria-labelledby="patient-heading">
          <h2 id="patient-heading">{{ t('appointments.sections.patient') }}</h2>
          <dl v-if="appointment.patient" class="definition-list">
            <dt>{{ t('patients.fields.phone') }}</dt>
            <dd>{{ formatKenyanPhone(appointment.patient.phone) }}</dd>
          </dl>
          <p v-if="appointment.patient && auth.can('patients.view')">
            <RouterLink :to="{ name: 'patient', params: { id: appointment.patient.id } }">
              {{ t('appointments.openPatient') }}
            </RouterLink>
          </p>
          <h2 class="fee-heading">{{ t('appointments.sections.fee') }}</h2>
          <dl class="definition-list">
            <dt>{{ t('appointments.fields.amount') }}</dt>
            <dd>{{ appointment.fee.amount > 0 ? `${appointment.fee.currency} ${appointment.fee.amount}` : t('appointments.noFee') }}</dd>
            <dt>{{ t('appointments.fields.paymentStatus') }}</dt>
            <dd>{{ t(`appointments.payment.${appointment.fee.payment_status}`) }}</dd>
          </dl>
          <AppointmentFeePanel
            v-if="appointment.fee.amount > 0"
            :appointment="appointment"
            @updated="(next: Appointment) => (appointment = next)"
          />
        </section>
      </div>

      <section v-if="timeline.length" class="timeline-section" aria-labelledby="timeline-heading">
        <h2 id="timeline-heading">{{ t('appointments.sections.timeline') }}</h2>
        <ol class="timeline">
          <li v-for="(entry, index) in timeline" :key="`${entry.at}-${index}`">
            <span class="when">{{ formatDateTime(entry.at) }}</span>
            <span class="what">
              <strong>{{ eventLabel(entry.event) }}</strong>
              <span v-if="entry.from && entry.from !== entry.to" class="muted">
                {{ statusLabel(entry.from) }} → {{ statusLabel(entry.to) }}
              </span>
              <span class="muted">· {{ entry.actor?.name ?? t(`appointments.actorType.${entry.actor_type}`) }}</span>
              <span v-if="entry.reason" class="reason">“{{ entry.reason }}”</span>
            </span>
          </li>
        </ol>
      </section>
    </template>
  </section>
</template>

<style scoped>
.triage-next {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
}

.triage-next p {
  margin: 0;
}

.register-first {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
}

.register-first p {
  margin: 0;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.actions button[aria-pressed='true'] {
  outline: 3px solid var(--color-accent);
  outline-offset: 2px;
}

.confirm-panel {
  margin: var(--space-3) 0 var(--space-4);
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
  background: var(--color-surface-muted);
  max-width: 48rem;
}

.confirm-title {
  margin: 0 0 var(--space-2);
  font-weight: 700;
}

.sections {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
  gap: var(--space-4) var(--space-5);
  margin-top: var(--space-4);
}

.sections h2,
.timeline-section h2 {
  margin: 0 0 var(--space-2);
  font-size: 1.0625rem;
}

.fee-heading {
  margin-top: var(--space-4) !important;
}

.timeline-section {
  margin-top: var(--space-5);
}

.timeline {
  list-style: none;
  margin: 0;
  padding: 0 0 0 var(--space-3);
  border-left: 3px solid var(--color-brand-tint);
}

.timeline li {
  position: relative;
  display: grid;
  grid-template-columns: 11rem 1fr;
  gap: var(--space-3);
  padding: var(--space-2) 0;
}

.timeline li::before {
  content: '';
  position: absolute;
  left: calc(-1 * var(--space-3) - 7px);
  top: 0.95rem;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--color-brand);
}

.when {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.what {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
}

.reason {
  flex-basis: 100%;
  font-style: italic;
}

.muted {
  color: var(--color-text-muted);
}

@media (max-width: 40rem) {
  .timeline li {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
