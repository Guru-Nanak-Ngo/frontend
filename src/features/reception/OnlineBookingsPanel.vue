<script setup lang="ts">
/**
 * Reception inbox for bookings patients made themselves (website, patient app,
 * AI phone agent): requests waiting for approval, and approved bookings whose
 * patient is still provisional and must be registered before check-in.
 * Buttons come from `allowed_actions`; declining needs a reason the patient sees.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { listAppointments, runAppointmentAction, type Appointment } from '@/api/appointments'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { needsRegistration } from '@/domain/appointments'
import { t } from '@/i18n'
import { formatDateTime, hospitalToday } from '@/i18n/format'

const REFRESH_MS = 60_000
/** Channels where the patient booked without staff. */
const SELF_SERVICE = ['public_web', 'patient_app', 'ai_agent']

const emit = defineEmits<{ changed: [] }>()

const pending = ref<Appointment[]>([])
const toRegister = ref<Appointment[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const actionError = ref<unknown>(null)
const notice = ref<string | null>(null)
const busyId = ref<string | null>(null)
const declining = ref<string | null>(null)
const reason = ref('')
const reasonMissing = ref(false)
const open = ref(true)

const count = computed(() => pending.value.length + toRegister.value.length)

let timer: ReturnType<typeof setInterval> | undefined

async function load(silent = false): Promise<void> {
  if (!silent) loading.value = true
  error.value = null
  const from = hospitalToday()
  try {
    const [waiting, approved] = await Promise.all([
      listAppointments({ status: 'pending', from, per_page: 100 }),
      listAppointments({ status: 'approved', from, per_page: 100 }),
    ])
    pending.value = waiting.data
    toRegister.value = approved.data.filter(
      (a) => SELF_SERVICE.includes(a.channel) && (a.patient?.registration_status === 'provisional' || needsRegistration(a.allowed_actions)),
    )
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

async function approve(appointment: Appointment): Promise<void> {
  if (busyId.value) return
  busyId.value = appointment.id
  actionError.value = null
  notice.value = null
  try {
    await runAppointmentAction(appointment.id, 'approve')
    notice.value = t('reception.online.approved', { name: appointment.patient?.full_name ?? '', ref: appointment.reference })
    await load(true)
    emit('changed')
  } catch (err) {
    actionError.value = err
  } finally {
    busyId.value = null
  }
}

async function decline(appointment: Appointment): Promise<void> {
  reasonMissing.value = !reason.value.trim()
  if (reasonMissing.value || busyId.value) return
  busyId.value = appointment.id
  actionError.value = null
  notice.value = null
  try {
    await runAppointmentAction(appointment.id, 'reject', { reason: reason.value.trim() })
    notice.value = t('reception.online.declined', { ref: appointment.reference })
    declining.value = null
    reason.value = ''
    await load(true)
    emit('changed')
  } catch (err) {
    actionError.value = err
  } finally {
    busyId.value = null
  }
}

function channelLabel(channel: string): string {
  const key = `reception.online.channels.${channel}`
  const text = t(key)
  return text === key ? channel : text
}

function isProvisional(a: Appointment): boolean {
  return a.patient?.registration_status === 'provisional' || needsRegistration(a.allowed_actions)
}

onMounted(() => {
  void load()
  timer = setInterval(() => {
    if (document.visibilityState === 'visible' && !busyId.value && !declining.value) void load(true)
  }, REFRESH_MS)
})
onBeforeUnmount(() => clearInterval(timer))

defineExpose({ reload: () => load(true) })
</script>

<template>
  <section class="online card" aria-labelledby="online-title">
    <div class="head">
      <h2 id="online-title">
        {{ t('reception.online.title') }}
        <span v-if="!loading" class="count" :class="{ zero: !count }">{{ count }}</span>
      </h2>
      <button type="button" class="secondary small" :aria-expanded="open" @click="open = !open">
        {{ open ? t('reception.online.hide') : t('reception.online.show') }}
      </button>
    </div>

    <template v-if="open">
      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <ApiErrorMessage v-if="actionError" :error="actionError" />

      <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
      <ApiErrorMessage v-else-if="error" :error="error">
        <button type="button" @click="load()">{{ t('common.retry') }}</button>
      </ApiErrorMessage>

      <template v-else>
        <h3>{{ t('reception.online.pending', { n: pending.length }) }}</h3>
        <p v-if="!pending.length" class="hint">{{ t('reception.online.nonePending') }}</p>
        <ul v-else class="rows" role="list">
          <li v-for="a in pending" :key="a.id" class="row">
            <div class="main">
              <p class="who">
                <strong>{{ a.patient?.full_name }}</strong>
                <span class="muted"> · {{ a.reference }}</span>
                <StatusBadge :label="channelLabel(a.channel)" />
                <StatusBadge v-if="isProvisional(a)" :label="t('reception.online.newPatient')" tone="warning" />
              </p>
              <p class="muted">
                {{ formatDateTime(a.start_at) }} · {{ a.department?.name }}
                <span>· {{ a.practitioner?.name ?? t('reception.online.anyDoctor') }}</span>
                · {{ a.visit_type.label }}
              </p>
              <p v-if="a.reason" class="reason">“{{ a.reason }}”</p>
              <p v-if="a.patient?.phone" class="muted small">{{ a.patient.phone }}</p>
            </div>
            <div class="actions">
              <button v-if="a.allowed_actions.includes('approve')" type="button" class="small" :disabled="busyId !== null" @click="approve(a)">
                {{ t('appointments.actions.approve') }}
              </button>
              <button
                v-if="a.allowed_actions.includes('reject') && declining !== a.id"
                type="button"
                class="secondary small"
                :disabled="busyId !== null"
                @click="declining = a.id; reason = ''; reasonMissing = false"
              >
                {{ t('appointments.actions.reject') }}
              </button>
              <RouterLink
                v-if="isProvisional(a) && a.patient"
                class="button secondary small"
                :to="{ name: 'patient-register', params: { id: a.patient.id }, query: { appointment: a.id } }"
              >
                {{ t('registration.registerPatient') }}
              </RouterLink>
              <RouterLink class="button secondary small" :to="{ name: 'appointment', params: { id: a.id } }">{{ t('reception.online.open') }}</RouterLink>
            </div>
            <form v-if="declining === a.id" class="decline" novalidate @submit.prevent="decline(a)">
              <div class="field">
                <label :for="`decline-${a.id}`">{{ t('reception.online.declineReason') }}</label>
                <input :id="`decline-${a.id}`" v-model="reason" maxlength="500" :aria-invalid="reasonMissing" />
                <p v-if="reasonMissing" class="field-error">{{ t('appointments.reasonRequired') }}</p>
              </div>
              <button type="submit" class="danger small" :disabled="busyId !== null">{{ t('reception.online.confirmDecline') }}</button>
              <button type="button" class="secondary small" @click="declining = null">{{ t('common.cancel') }}</button>
            </form>
          </li>
        </ul>

        <h3>{{ t('reception.online.toRegister', { n: toRegister.length }) }}</h3>
        <p v-if="!toRegister.length" class="hint">{{ t('reception.online.noneToRegister') }}</p>
        <ul v-else class="rows" role="list">
          <li v-for="a in toRegister" :key="a.id" class="row">
            <div class="main">
              <p class="who">
                <strong>{{ a.patient?.full_name }}</strong>
                <span class="muted"> · {{ a.reference }}</span>
                <StatusBadge :label="channelLabel(a.channel)" />
              </p>
              <p class="muted">{{ formatDateTime(a.start_at) }} · {{ a.department?.name }} · {{ a.practitioner?.name ?? t('reception.online.anyDoctor') }}</p>
            </div>
            <div class="actions">
              <RouterLink
                v-if="a.patient"
                class="button small"
                :to="{ name: 'patient-register', params: { id: a.patient.id }, query: { appointment: a.id } }"
              >
                {{ t('registration.registerPatient') }}
              </RouterLink>
              <RouterLink class="button secondary small" :to="{ name: 'appointment', params: { id: a.id } }">{{ t('reception.online.open') }}</RouterLink>
            </div>
          </li>
        </ul>
      </template>
    </template>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.head h2 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--font-size-lg);
}

.count {
  display: inline-grid;
  place-items: center;
  min-width: 1.75rem;
  height: 1.75rem;
  padding: 0 var(--space-2);
  border-radius: 999px;
  background: var(--color-accent);
  color: var(--color-accent-contrast);
  font-size: var(--font-size-sm);
  font-weight: 800;
}

.count.zero {
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
}

h3 {
  margin: var(--space-3) 0 var(--space-1);
  font-size: var(--font-size-base);
}

.rows {
  margin: 0;
  padding: 0;
  list-style: none;
}

.row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
}

.row p {
  margin: 0;
}

.who {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
}

.reason {
  font-style: italic;
}

.small {
  font-size: var(--font-size-sm);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-1);
}

.decline {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
  flex-basis: 100%;
}

.decline .field {
  flex: 1 1 18rem;
  margin: 0;
}

button.small,
.button.small {
  min-height: 2.25rem;
  padding: 0 var(--space-3);
}
</style>
