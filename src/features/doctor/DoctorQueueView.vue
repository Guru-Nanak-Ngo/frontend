<script setup lang="ts">
/**
 * Doctor queue (GET /appointments/doctor-queue): the patient in consultation
 * first, then lab results ready, then emergency → urgent → standard. Lab
 * markers come from the backend; critical results are red. Refreshes every
 * 30 s while the tab is visible.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { runAppointmentAction } from '@/api/appointments'
import { getAppointmentConsultation, getDoctorQueue, type DoctorQueue, type DoctorQueueEntry } from '@/api/consultations'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { priorityTone } from '@/domain/triage'
import { t } from '@/i18n'
import { formatDate, formatTime, hospitalToday } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const REFRESH_MS = 30_000

const auth = useAuthStore()
const router = useRouter()

const date = ref(hospitalToday())
const mine = ref(true)
const queue = ref<DoctorQueue | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const busyId = ref<string | null>(null)
const actionError = ref<unknown>(null)

const canStart = computed(() => auth.can('appointments.start'))
const isToday = computed(() => date.value === hospitalToday())

let timer: ReturnType<typeof setInterval> | undefined
let controller: AbortController | null = null

async function load(silent = false): Promise<void> {
  controller?.abort()
  const current = new AbortController()
  controller = current
  if (!silent) loading.value = true
  error.value = null
  try {
    queue.value = await getDoctorQueue({ date: date.value, mine: mine.value }, current.signal)
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err
  } finally {
    if (controller === current) loading.value = false
  }
}

watch([date, mine], () => void load())

function labLabel(entry: DoctorQueueEntry): string | null {
  const lab = entry.lab
  if (!lab) return null
  if (lab.results_ready) return lab.critical ? t('doctor.queue.labCritical') : t('doctor.queue.labReady')
  if (lab.ready > 0) return t('doctor.queue.labPartial', { ready: lab.ready, total: lab.ready + lab.open })
  return t('doctor.queue.labOpen', { n: lab.open })
}

function labTone(entry: DoctorQueueEntry): 'alert' | 'success' | 'neutral' {
  if (entry.lab?.critical) return 'alert'
  if (entry.lab?.results_ready) return 'success'
  return 'neutral'
}

function isInConsultation(entry: DoctorQueueEntry): boolean {
  return entry.appointment.status.value === 'in_progress'
}

async function openConsultation(entry: DoctorQueueEntry): Promise<void> {
  const consultation = await getAppointmentConsultation(entry.appointment.id)
  await router.push({ name: 'consultation', params: { id: consultation.id } })
}

async function start(entry: DoctorQueueEntry): Promise<void> {
  if (busyId.value) return
  busyId.value = entry.appointment.id
  actionError.value = null
  try {
    if (!isInConsultation(entry)) await runAppointmentAction(entry.appointment.id, 'start')
    await openConsultation(entry)
  } catch (err) {
    actionError.value = err
    void load(true)
  } finally {
    busyId.value = null
  }
}

onMounted(() => {
  void load()
  timer = setInterval(() => {
    if (document.visibilityState === 'visible' && isToday.value) void load(true)
  }, REFRESH_MS)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  controller?.abort()
})
</script>

<template>
  <section class="doctor-queue">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('doctor.queue.heading') }}</h1>
        <p class="page-intro">{{ t('doctor.queue.intro') }}</p>
      </div>
    </div>

    <div class="filters">
      <div class="field">
        <label for="dq-date">{{ t('doctor.queue.date') }}</label>
        <input id="dq-date" v-model="date" type="date" />
      </div>
      <label class="checkbox">
        <input v-model="mine" type="checkbox" />
        <span>{{ t('doctor.queue.mine') }}</span>
      </label>
      <button type="button" class="secondary" :disabled="loading" @click="load()">{{ t('doctor.queue.refresh') }}</button>
    </div>

    <ApiErrorMessage v-if="actionError" :error="actionError" />

    <p v-if="loading && !queue" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load()">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="queue">
      <h2>{{ t('doctor.queue.ready', { n: queue.queue.length }) }} · {{ formatDate(date) }}</h2>
      <p v-if="!queue.queue.length" class="state-message" role="status">{{ t('doctor.queue.empty') }}</p>
      <ol v-else class="entries" role="list">
        <li v-for="entry in queue.queue" :key="entry.appointment.id" class="entry card" :class="{ current: isInConsultation(entry), critical: entry.lab?.critical }">
          <div class="number" :aria-label="t('doctor.queue.number')">{{ entry.appointment.queue_number ?? '–' }}</div>
          <div class="who">
            <p class="name">
              <RouterLink v-if="entry.appointment.patient" :to="{ name: 'patient', params: { id: entry.appointment.patient.id } }">
                {{ entry.appointment.patient.full_name }}
              </RouterLink>
            </p>
            <p class="meta">
              <span v-if="entry.appointment.patient">{{ entry.appointment.patient.patient_no }}</span>
              <span v-if="entry.appointment.patient?.age !== null && entry.appointment.patient?.age !== undefined">
                · {{ t('doctor.queue.age', { age: entry.appointment.patient.age }) }}
              </span>
              <span v-if="entry.appointment.checked_in_at"> · {{ t('doctor.queue.checkedIn', { time: formatTime(entry.appointment.checked_in_at) ?? '' }) }}</span>
            </p>
            <p v-if="entry.triage?.chief_complaint" class="complaint">{{ entry.triage.chief_complaint }}</p>
            <p v-for="(flag, i) in entry.triage?.flags ?? []" :key="i" class="flag" :class="flag.severity">{{ flag.message }}</p>
          </div>
          <div class="badges">
            <StatusBadge v-if="isInConsultation(entry)" :label="t('doctor.queue.inConsultation')" tone="success" />
            <StatusBadge
              v-if="entry.triage?.priority"
              :label="t(`triage.priority.${entry.triage.priority}`)"
              :tone="priorityTone(entry.triage.priority)"
            />
            <StatusBadge
              v-if="entry.triage?.early_warning_score !== null && entry.triage?.early_warning_score !== undefined"
              :label="t('triage.news', { score: entry.triage.early_warning_score })"
            />
            <StatusBadge v-if="labLabel(entry)" :label="labLabel(entry)!" :tone="labTone(entry)" />
          </div>
          <div class="actions">
            <button
              v-if="canStart && (entry.appointment.allowed_actions.includes('start') || isInConsultation(entry))"
              type="button"
              :disabled="busyId !== null"
              @click="start(entry)"
            >
              {{ isInConsultation(entry) ? t('doctor.queue.continue') : t('doctor.queue.start') }}
            </button>
          </div>
        </li>
      </ol>

      <h2 class="waiting-title">{{ t('doctor.queue.awaitingTriage', { n: queue.awaiting_triage.length }) }}</h2>
      <p v-if="!queue.awaiting_triage.length" class="hint">{{ t('doctor.queue.noneAwaiting') }}</p>
      <ul v-else class="waiting" role="list">
        <li v-for="entry in queue.awaiting_triage" :key="entry.appointment.id">
          {{ entry.appointment.queue_number ?? '–' }} · {{ entry.appointment.patient?.full_name }}
          <span class="muted"> · {{ t('doctor.queue.waitingNurse') }}</span>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2) var(--space-4);
  margin-bottom: var(--space-3);
}

.filters .field {
  margin: 0;
}

.entries {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.entry {
  display: grid;
  grid-template-columns: 3rem 1fr auto auto;
  align-items: center;
  gap: var(--space-3);
  margin: 0;
}

.entry.current {
  border-color: var(--color-success);
}

.entry.critical {
  border-left: 6px solid var(--color-alert);
}

.number {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
  font-size: var(--font-size-lg);
  font-weight: 800;
}

.who p {
  margin: 0;
}

.name {
  font-weight: 700;
}

.meta,
.complaint {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.flag {
  font-size: var(--font-size-sm);
  color: var(--color-warning);
}

.flag.critical {
  color: var(--color-alert);
  font-weight: 700;
}

.badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  justify-content: flex-end;
}

.waiting-title {
  margin-top: var(--space-5);
  font-size: var(--font-size-lg);
}

.waiting {
  margin: 0;
  padding-left: var(--space-4);
}

@media (max-width: 48rem) {
  .entry {
    grid-template-columns: 3rem 1fr;
  }

  .badges,
  .actions {
    grid-column: 2;
    justify-content: flex-start;
  }
}
</style>
