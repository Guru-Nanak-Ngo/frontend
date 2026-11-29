<script setup lang="ts">
/**
 * Reception / clinic board for one day (GET /appointments/board).
 * Buttons come only from each appointment's `allowed_actions`. One-click
 * steps (approve, check in, start, complete) run here; anything that needs
 * a reason opens the appointment. Refreshes every minute while visible.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { getBoard, runAppointmentAction, type Appointment, type Board } from '@/api/appointments'
import { listDepartments, type Department } from '@/api/departments'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import LinkCardPanel from '@/components/LinkCardPanel.vue'
import OnlineBookingsPanel from './OnlineBookingsPanel.vue'
import AppointmentStatusBadge from '@/components/AppointmentStatusBadge.vue'
import { BOARD_TOTALS, needsRegistration, needsTriage, quickActions, supportedActions } from '@/domain/appointments'
import { useOpenTriage } from '@/composables/useOpenTriage'
import { t } from '@/i18n'
import { formatDate, formatTime, hospitalToday } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const REFRESH_MS = 60_000

const auth = useAuthStore()
const { openTriage, opening, openError, noVisit } = useOpenTriage()

const date = ref(hospitalToday())
const department = ref('')
const departments = ref<Department[]>([])

const board = ref<Board | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const updatedAt = ref<string | null>(null)

const busyId = ref<string | null>(null)
/** After check-in, offer to link a pass card to the visit that was just opened. */
const linkFor = ref<{ id: string; name: string } | null>(null)
const actionError = ref<unknown>(null)
const notice = ref<string | null>(null)

const isToday = computed(() => date.value === hospitalToday())
const totalCount = computed(() => Object.values(board.value?.totals ?? {}).reduce((sum, n) => sum + n, 0))

let controller: AbortController | null = null
let timer: ReturnType<typeof setInterval> | undefined

async function load(silent = false): Promise<void> {
  controller?.abort()
  const current = new AbortController()
  controller = current
  if (!silent) loading.value = true
  error.value = null
  try {
    board.value = await getBoard(date.value, department.value || undefined, current.signal)
    updatedAt.value = new Date().toISOString()
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err
  } finally {
    if (controller === current) loading.value = false
  }
}

watch([date, department], () => {
  notice.value = null
  actionError.value = null
  void load()
})

function onVisibility(): void {
  if (document.visibilityState === 'visible') void load(true)
}

async function run(appointment: Appointment, action: string): Promise<void> {
  if (busyId.value) return
  busyId.value = appointment.id
  actionError.value = null
  notice.value = null
  try {
    const updated = await runAppointmentAction(appointment.id, action)
    const who = updated.patient?.full_name ?? appointment.patient?.full_name ?? ''
    if (action === 'check_in' && auth.can('tags.assign')) {
      const patient = updated.patient ?? appointment.patient
      if (patient) linkFor.value = { id: patient.id, name: patient.full_name }
    }
    notice.value =
      action === 'check_in' && updated.queue_number !== null
        ? t('reception.done.checkInQueue', { name: who, queue: updated.queue_number })
        : t(`reception.done.${action}`, { name: who })
    await load(true)
  } catch (err) {
    actionError.value = err
    await load(true)
  } finally {
    busyId.value = null
  }
}

function hasMoreActions(appointment: Appointment): boolean {
  return supportedActions(appointment.allowed_actions).length > quickActions(appointment.allowed_actions).length
}

onMounted(async () => {
  void load()
  timer = setInterval(() => {
    if (document.visibilityState === 'visible' && !busyId.value) void load(true)
  }, REFRESH_MS)
  document.addEventListener('visibilitychange', onVisibility)
  if (auth.can('departments.view')) {
    try {
      departments.value = await listDepartments()
    } catch {
      // The department filter just stays hidden.
    }
  }
})

onBeforeUnmount(() => {
  controller?.abort()
  clearInterval(timer)
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <section class="board-page">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('reception.heading') }}</h1>
        <p class="page-intro">
          {{ isToday ? t('reception.today') : formatDate(date) }}
          <span v-if="updatedAt" class="updated">· {{ t('reception.updated', { time: formatTime(updatedAt) ?? '' }) }}</span>
        </p>
      </div>
      <div class="buttons">
        <RouterLink v-if="auth.can('appointments.create')" class="button" :to="{ name: 'appointment-new' }">
          {{ t('booking.newAppointment') }}
        </RouterLink>
        <button type="button" class="secondary" :disabled="loading" @click="load()">{{ t('reception.refresh') }}</button>
      </div>
    </div>

    <form class="filters" @submit.prevent>
      <label>
        <span>{{ t('reception.date') }}</span>
        <input v-model="date" type="date" required />
      </label>
      <label v-if="departments.length">
        <span>{{ t('reception.department') }}</span>
        <select v-model="department">
          <option value="">{{ t('reception.allDepartments') }}</option>
          <option v-for="dept in departments" :key="dept.slug" :value="dept.slug">{{ dept.name }}</option>
        </select>
      </label>
      <button v-if="!isToday" type="button" class="secondary today" @click="date = hospitalToday()">
        {{ t('reception.backToToday') }}
      </button>
    </form>

    <OnlineBookingsPanel @changed="load(true)" />

    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <ApiErrorMessage v-if="actionError" :error="actionError" />
    <ApiErrorMessage v-if="openError" :error="openError" />
    <p v-if="noVisit" class="warning" role="alert">{{ t('triage.noOpenVisit') }}</p>

    <ApiErrorMessage v-if="error" :error="error">
      <button type="button" @click="load()">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <p v-else-if="loading && !board" class="state-message" role="status">{{ t('common.loading') }}</p>

    <template v-else-if="board">
      <ul class="totals" role="list" :aria-label="t('reception.totals')">
        <li v-for="status in BOARD_TOTALS" :key="status" :class="`total-${status}`">
          <span class="count">{{ board.totals[status] ?? 0 }}</span>
          <span class="label">{{ t(`appointments.status.${status}`) }}</span>
        </li>
      </ul>

      <p v-if="!totalCount" class="state-message" role="status">{{ t('reception.empty') }}</p>

      <div v-else class="columns">
        <section
          v-for="column in board.practitioners"
          :key="column.practitioner.id"
          class="column"
          :aria-labelledby="`col-${column.practitioner.id}`"
        >
          <header class="column-head">
            <h2 :id="`col-${column.practitioner.id}`">{{ column.practitioner.name }}</h2>
            <p class="muted">{{ t('reception.queueCount', { count: column.queue.length }) }}</p>
          </header>

          <div class="serving" :class="{ idle: !column.now_serving }">
            <p class="serving-label">{{ t('reception.nowServing') }}</p>
            <p v-if="column.now_serving" class="serving-who">
              <span v-if="column.now_serving.queue_number !== null" class="queue-no">
                {{ column.now_serving.queue_number }}
              </span>
              <RouterLink :to="{ name: 'appointment', params: { id: column.now_serving.id } }">
                {{ column.now_serving.patient }}
              </RouterLink>
            </p>
            <p v-else class="muted">{{ t('reception.nobody') }}</p>
          </div>

          <div v-if="column.queue.length" class="queue">
            <p class="serving-label">{{ t('reception.waiting') }}</p>
            <ol>
              <li v-for="item in column.queue" :key="item.id">
                <span class="queue-no small">{{ item.queue_number ?? '–' }}</span>
                <RouterLink :to="{ name: 'appointment', params: { id: item.id } }">{{ item.patient }}</RouterLink>
              </li>
            </ol>
          </div>

          <ul class="appointments" role="list">
            <li v-for="appointment in column.appointments" :key="appointment.id" class="appointment">
              <div class="appt-main">
                <span class="time">{{ formatTime(appointment.start_at) }}</span>
                <span class="who">
                  <RouterLink :to="{ name: 'appointment', params: { id: appointment.id } }">
                    {{ appointment.patient?.full_name ?? appointment.reference }}
                  </RouterLink>
                  <span v-if="appointment.patient" class="muted small-text">{{ appointment.patient.patient_no }}</span>
                </span>
                <AppointmentStatusBadge :status="appointment.status" />
              </div>
              <div
                v-if="
                  quickActions(appointment.allowed_actions).length ||
                  hasMoreActions(appointment) ||
                  needsRegistration(appointment.allowed_actions) ||
                  needsTriage(appointment.allowed_actions)
                "
                class="appt-actions"
              >
                <RouterLink
                  v-if="needsRegistration(appointment.allowed_actions) && appointment.patient"
                  class="button small"
                  :to="{ name: 'patient-register', params: { id: appointment.patient.id }, query: { appointment: appointment.id } }"
                >
                  {{ t('registration.registerPatient') }}
                </RouterLink>
                <button
                  v-if="needsTriage(appointment.allowed_actions) && appointment.patient"
                  type="button"
                  class="small"
                  :disabled="opening !== null"
                  @click="openTriage(appointment.patient.id)"
                >
                  {{ t('triage.open') }}
                </button>
                <button
                  v-for="action in quickActions(appointment.allowed_actions)"
                  :key="action"
                  type="button"
                  class="small"
                  :disabled="busyId !== null"
                  @click="run(appointment, action)"
                >
                  {{ busyId === appointment.id ? t('common.saving') : t(`appointments.actions.${action}`) }}
                </button>
                <RouterLink
                  v-if="hasMoreActions(appointment)"
                  class="more"
                  :to="{ name: 'appointment', params: { id: appointment.id } }"
                >
                  {{ t('reception.more') }}
                </RouterLink>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </template>
    <Teleport to="body">
      <div v-if="linkFor" class="link-backdrop" @keydown.esc="linkFor = null">
        <div class="link-dialog" role="dialog" aria-modal="true" aria-labelledby="link-card-title">
          <LinkCardPanel :patient-id="linkFor.id" :patient-name="linkFor.name" autofocus />
          <div class="buttons">
            <button type="button" class="secondary link-close" @click="linkFor = null">{{ t('cards.link.closeDialog') }}</button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
.link-backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: start center;
  padding: var(--space-6) var(--space-3);
  background: rgba(6, 33, 180, 0.35);
}

.link-dialog {
  width: min(100%, 36rem);
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  border-top: 6px solid var(--color-accent);
  background: var(--color-surface);
  box-shadow: var(--shadow-2);
}

.updated {
  color: var(--color-text-muted);
}

.filters .today {
  align-self: flex-end;
}

.totals {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  list-style: none;
  margin: 0 0 var(--space-4);
  padding: 0;
}

.totals li {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
}

.totals .count {
  font-size: 1.375rem;
  font-weight: 800;
  color: var(--color-brand-dark);
  font-variant-numeric: tabular-nums;
}

.totals .label {
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.totals .total-pending .count,
.totals .total-pending_payment .count {
  color: var(--color-warning);
}

.totals .total-checked_in .count,
.totals .total-in_progress .count {
  color: var(--color-success);
}

.columns {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
  gap: var(--space-4);
  align-items: start;
}

.column {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  overflow: hidden;
}

.column-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-3) var(--space-2);
  border-bottom: 3px solid var(--color-accent);
}

.column-head h2 {
  margin: 0;
  font-size: 1.0625rem;
}

.column-head p {
  margin: 0;
  font-size: var(--font-size-sm);
}

.serving,
.queue {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--color-border);
}

.serving {
  background: var(--color-success-surface);
}

.serving.idle {
  background: var(--color-surface-muted);
}

.serving p,
.queue p {
  margin: 0;
}

.serving-label {
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--color-text-muted);
}

.serving-who {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-weight: 700;
}

.queue ol {
  list-style: none;
  margin: var(--space-1) 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.queue li {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.queue-no {
  display: inline-grid;
  place-items: center;
  min-width: 2rem;
  height: 2rem;
  padding: 0 var(--space-1);
  border-radius: 999px;
  background: var(--color-brand);
  color: var(--color-brand-contrast);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.queue-no.small {
  min-width: 1.625rem;
  height: 1.625rem;
  font-size: 0.8125rem;
  background: var(--color-accent);
  color: var(--color-accent-contrast);
}

.appointments {
  list-style: none;
  margin: 0;
  padding: 0;
}

.appointment {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--color-border);
}

.appointment:last-child {
  border-bottom: 0;
}

.appt-main {
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  gap: var(--space-2);
}

.time {
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--color-brand-dark);
}

.who {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.small-text {
  font-size: 0.75rem;
}

.appt-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

button.small,
.button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}

.more {
  font-size: var(--font-size-sm);
}

.muted {
  color: var(--color-text-muted);
}
</style>
