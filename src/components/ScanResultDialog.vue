<script setup lang="ts">
/**
 * Scan a pass card and act on the backend's answer. The same dialog at every
 * station (front office, triage, doctor, lab, pharmacy, ward).
 *
 * - active: patient banner and visit, then the staff member MUST confirm name
 *   and date of birth with the patient before any link into the record appears.
 * - unassigned: send to front office. Nothing opens.
 * - expired / void: blocking red state with the reason. Nothing opens.
 * - not found / no permission / network: clear message. Nothing opens.
 * The card value is sent in a POST body only, never logged or put in a URL.
 */
import { computed, nextTick, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { ApiError, apiErrorMessageKey } from '@/api/client'
import { scanTag, type ScanResult } from '@/api/tags'
import AppointmentStatusBadge from '@/components/AppointmentStatusBadge.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import QrScanInput from '@/components/QrScanInput.vue'
import ReplaceCardPanel from '@/components/ReplaceCardPanel.vue'
import { canOpenRecord, cardStateFromTag, scanPurpose } from '@/domain/cards'
import { t } from '@/i18n'
import { formatDate, formatTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const auth = useAuthStore()

const looking = ref(false)
const result = ref<ScanResult | null>(null)
const error = ref<unknown>(null)
/** null = not yet asked, true = staff confirmed, false = details didn't match. */
const confirmed = ref<boolean | null>(null)
const replacing = ref(false)
const scanner = ref<InstanceType<typeof QrScanInput> | null>(null)
/** Replacing is a front-office task: needs card management as well as assignment. */
const canReplace = computed(() => auth.can('tags.assign') && auth.can('tags.manage'))

const state = computed(() => (result.value ? cardStateFromTag(result.value.tag.status) : null))
const opensRecord = computed(() => (result.value ? canOpenRecord(result.value) : false))
const dangerAlerts = computed(() => result.value?.alerts.filter((a) => a.level === 'danger') ?? [])
const errorMessage = computed(() => {
  if (!error.value) return null
  if (error.value instanceof ApiError) {
    if (error.value.kind === 'not_found') return t('cards.scan.notFound')
    if (error.value.kind === 'forbidden') return t('cards.scan.forbidden')
    return t(apiErrorMessageKey[error.value.kind])
  }
  return t('errors.server')
})

function reset(): void {
  result.value = null
  error.value = null
  confirmed.value = null
  replacing.value = false
}

watch(
  () => props.open,
  async (open) => {
    reset()
    if (open) {
      await nextTick()
      scanner.value?.focus()
    }
  },
)

async function lookUp(value: string): Promise<void> {
  reset()
  looking.value = true
  try {
    result.value = await scanTag(value, scanPurpose(auth.activeRole ?? auth.roles[0] ?? null))
  } catch (err) {
    error.value = err
  } finally {
    looking.value = false
  }
}

function close(): void {
  reset()
  emit('close')
}

function onReplaced(): void {
  replacing.value = false
  reset()
}
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="backdrop" @click.self="close" @keydown.esc="close">
      <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="scan-title">
        <header class="dialog-head">
          <h2 id="scan-title">{{ t('cards.scan.title') }}</h2>
          <button type="button" class="secondary small" @click="close">{{ t('cards.scan.close') }}</button>
        </header>

        <QrScanInput ref="scanner" id-prefix="scan" :busy="looking" @scan="lookUp" />

        <div v-if="errorMessage" class="state error" role="alert">
          <p class="state-title">{{ errorMessage }}</p>
        </div>

        <template v-else-if="result && state">
          <!-- Unassigned -->
          <div v-if="state === 'unassigned'" class="state info" role="status">
            <p class="state-title">{{ t('cards.scan.unassigned') }}</p>
            <p class="mono">{{ result.tag.code }}</p>
          </div>

          <!-- Expired (proposed backend state, B19) -->
          <div v-else-if="state === 'expired'" class="state blocking" role="alert">
            <p class="state-title">
              {{
                result.visit?.closed_at
                  ? t('cards.scan.expiredOn', { date: formatDate(result.visit.closed_at.slice(0, 10)) ?? '' })
                  : t('cards.scan.expired')
              }}
            </p>
            <p class="mono">{{ result.tag.code }}</p>
          </div>

          <!-- Void (lost / retired) -->
          <div v-else-if="state === 'void'" class="state blocking" role="alert">
            <p class="state-title">{{ t('cards.scan.void') }}</p>
            <p v-for="alert in dangerAlerts" :key="alert.message" class="reason">{{ alert.message }}</p>
            <p class="mono">{{ result.tag.code }}</p>
          </div>

          <!-- Active, but no patient came back: never open anything -->
          <div v-else-if="!opensRecord" class="state info" role="status">
            <p class="state-title">{{ t('cards.scan.unassigned') }}</p>
          </div>

          <!-- Active with a patient -->
          <template v-else-if="result.patient">
            <PatientBanner
              :patient="result.patient"
              :token="result.visit?.visit_no ?? null"
              :card="{ code: result.tag.code, state: 'active' }"
            />

            <div v-if="confirmed === null" class="state confirm" role="alertdialog" aria-labelledby="confirm-title">
              <p id="confirm-title" class="state-title">{{ t('cards.scan.confirmTitle') }}</p>
              <p>{{ t('cards.scan.confirmBody') }}</p>
              <div class="buttons">
                <button type="button" @click="confirmed = true">{{ t('cards.scan.match') }}</button>
                <button type="button" class="danger" @click="confirmed = false">{{ t('cards.scan.noMatch') }}</button>
              </div>
            </div>

            <div v-else-if="confirmed === false" class="state blocking" role="alert">
              <p class="state-title">{{ t('cards.scan.mismatch') }}</p>
            </div>

            <template v-if="confirmed === true">
              <p class="notice" role="status">{{ t('cards.scan.confirmed') }}</p>
              <dl v-if="result.visit" class="definition-list">
                <dt>{{ t('cards.scan.visit') }}</dt>
                <dd>{{ result.visit.visit_no }} · {{ t(`cards.visitType.${result.visit.type}`) }}</dd>
                <template v-if="result.visit.location">
                  <dt>{{ t('cards.scan.location') }}</dt>
                  <dd>{{ result.visit.location }}</dd>
                </template>
              </dl>
              <ul v-if="result.appointments_today.length" class="appointments" role="list">
                <li v-for="appt in result.appointments_today" :key="appt.id">
                  <span class="mono">{{ formatTime(appt.start_at) }}</span>
                  <RouterLink v-if="auth.can('appointments.view')" :to="{ name: 'appointment', params: { id: appt.id } }" @click="close">
                    {{ appt.department }} · {{ appt.practitioner }}
                  </RouterLink>
                  <span v-else>{{ appt.department }} · {{ appt.practitioner }}</span>
                  <AppointmentStatusBadge :status="appt.status" />
                </li>
              </ul>
              <div class="buttons">
                <RouterLink
                  v-if="result.visit && result.visit.allowed_actions.includes('record_vitals')"
                  class="button"
                  :to="{ name: 'visit-triage', params: { id: result.visit.id } }"
                  @click="close"
                >
                  {{ t('triage.open') }}
                </RouterLink>
                <RouterLink
                  v-if="auth.can('patients.view')"
                  class="button"
                  :class="{ secondary: result.visit?.allowed_actions.includes('record_vitals') }"
                  :to="{ name: 'patient', params: { id: result.patient.id } }"
                  @click="close"
                >
                  {{ t('cards.scan.openRecord') }}
                </RouterLink>
              </div>
            </template>

            <!-- Front office only (tags.manage + tags.assign): replace, after the identity check either way -->
            <template v-if="confirmed !== null && canReplace">
              <button v-if="!replacing" type="button" class="secondary replace" @click="replacing = true">
                {{ t('cards.replace.open') }}
              </button>
              <ReplaceCardPanel
                v-else
                :patient-id="result.patient.id"
                :old-card="{ id: result.tag.id, code: result.tag.code }"
                @replaced="onReplaced"
                @cancel="replacing = false"
              />
            </template>
          </template>
        </template>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: start center;
  padding: var(--space-5) var(--space-3);
  overflow-y: auto;
  background: rgba(6, 33, 180, 0.35);
}

.dialog {
  width: min(100%, 44rem);
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  border-top: 6px solid var(--color-accent);
  background: var(--color-surface);
  box-shadow: var(--shadow-2);
}

.dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.dialog-head h2 {
  margin: 0;
}

.state {
  margin: var(--space-3) 0;
  padding: var(--space-3);
  border-radius: var(--radius);
  border-left: 6px solid var(--color-border);
}

.state p {
  margin: 0 0 var(--space-1);
}

.state-title {
  font-weight: 800;
  font-size: 1.0625rem;
}

.state.info {
  background: var(--color-brand-tint);
  border-left-color: var(--color-brand);
  color: var(--color-brand-dark);
}

.state.error,
.state.blocking {
  background: var(--color-alert-surface);
  border-left-color: var(--color-alert);
  color: var(--color-alert);
}

.state.blocking {
  border: 3px solid var(--color-alert);
  border-left-width: 8px;
}

.state.confirm {
  background: var(--color-warning-surface);
  border-left-color: var(--color-warning);
  color: var(--color-text);
}

.reason {
  font-weight: 600;
}

.appointments {
  list-style: none;
  margin: var(--space-2) 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.appointments li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.replace {
  margin-top: var(--space-3);
}

.mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}
</style>
