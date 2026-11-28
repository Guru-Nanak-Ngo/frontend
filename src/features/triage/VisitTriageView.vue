<script setup lang="ts">
/**
 * Triage for one visit: record vitals → backend scores and suggests →
 * the nurse confirms or overrides the priority (reason required) → the
 * patient joins the doctor's queue. The score never decides on its own.
 * Large touch targets (nurse station).
 */
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import {
  completeTriage,
  getVisit,
  getVisitVitals,
  recordVitals,
  type Priority,
  type TriageVisit,
  type VitalSigns,
} from '@/api/triage'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import {
  buildVitalsBody,
  CONSCIOUSNESS,
  emptyVitalsForm,
  needsOverrideReason,
  PRIORITIES,
  priorityTone,
  validateVitals,
  VITALS,
  warningTone,
  type VitalsErrors,
  type VitalsForm,
} from '@/domain/triage'
import { t } from '@/i18n'
import { formatDateTime, formatTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const router = useRouter()

const visit = ref<TriageVisit | null>(null)
const history = ref<VitalSigns[]>([])
const loading = ref(true)
const loadError = ref<unknown>(null)

const form = reactive<VitalsForm>(emptyVitalsForm())
const vitalsErrors = ref<VitalsErrors>({})
const serverErrors = ref<Record<string, string>>({})
const savingVitals = ref(false)
const vitalsError = ref<unknown>(null)
const lastReading = ref<VitalSigns | null>(null)

const priority = ref<Priority | ''>('')
const overrideReason = ref('')
const complaint = ref('')
const overrideMissing = ref(false)
const savingTriage = ref(false)
const triageError = ref<unknown>(null)
const done = ref(false)

const canRecord = computed(() => visit.value?.allowed_actions.includes('record_vitals') ?? false)
const canComplete = computed(() => auth.can('triage.perform') && visit.value?.status === 'active')
const suggested = computed<Priority | null>(
  () => lastReading.value?.suggested_priority ?? visit.value?.triage.suggested_priority ?? null,
)
const hasVitals = computed(() => Boolean(lastReading.value || visit.value?.triage.latest_vitals_at))
const overrideNeeded = computed(() => needsOverrideReason(priority.value, suggested.value))
const card = computed(() => {
  const tag = visit.value?.active_tags?.[0]
  return tag ? { code: tag.code, state: 'active' as const } : null
})
const formDirty = computed(() => JSON.stringify(form) !== JSON.stringify(emptyVitalsForm()))

useUnsavedChangesGuard(() => formDirty.value && !done.value)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    visit.value = await getVisit(props.id)
    complaint.value = visit.value.triage.chief_complaint ?? ''
    priority.value = visit.value.triage.priority ?? visit.value.triage.suggested_priority ?? ''
    lastReading.value = visit.value.latest_vitals ?? null
    if (auth.can('vitals.view')) {
      try {
        history.value = await getVisitVitals(props.id)
      } catch {
        history.value = []
      }
    }
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

watch(() => props.id, load, { immediate: true })

function fieldError(key: string): string | null {
  const local = vitalsErrors.value[key as keyof VitalsErrors]
  if (local) {
    const spec = VITALS.find((v) => v.key === key)
    return t(local, { min: spec?.min ?? '', max: spec?.max ?? '' })
  }
  return serverErrors.value[key] ?? null
}

async function saveVitals(): Promise<void> {
  if (!visit.value || savingVitals.value) return
  vitalsError.value = null
  serverErrors.value = {}
  vitalsErrors.value = validateVitals(form)
  if (Object.keys(vitalsErrors.value).length) return
  savingVitals.value = true
  try {
    const reading = await recordVitals(visit.value.id, buildVitalsBody(form))
    lastReading.value = reading
    history.value = [reading, ...history.value.filter((r) => r.id !== reading.id)]
    if (form.chief_complaint.trim()) complaint.value = form.chief_complaint.trim()
    // Start from the backend's suggestion; the nurse still confirms or changes it.
    priority.value = reading.suggested_priority ?? priority.value
    Object.assign(form, emptyVitalsForm())
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') {
      serverErrors.value = Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? '']))
    }
    vitalsError.value = err
  } finally {
    savingVitals.value = false
  }
}

async function submitTriage(): Promise<void> {
  if (!visit.value || savingTriage.value || !priority.value) return
  triageError.value = null
  overrideMissing.value = overrideNeeded.value && !overrideReason.value.trim()
  if (overrideMissing.value) return
  savingTriage.value = true
  try {
    visit.value = await completeTriage(visit.value.id, {
      priority: priority.value,
      ...(overrideNeeded.value ? { override_reason: overrideReason.value.trim() } : {}),
      ...(complaint.value.trim() ? { chief_complaint: complaint.value.trim() } : {}),
    })
    done.value = true
  } catch (err) {
    triageError.value = err
  } finally {
    savingTriage.value = false
  }
}

function vitalValue(reading: VitalSigns, key: string): string {
  if (key === 'blood_pressure') return reading.blood_pressure?.display ?? '–'
  const value = (reading as unknown as Record<string, unknown>)[key]
  return value === null || value === undefined ? '–' : String(value)
}
</script>

<template>
  <section class="triage">
    <RouterLink class="back-link" :to="{ name: 'triage-queue' }">{{ t('triage.backToQueue') }}</RouterLink>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="visit">
      <PatientBanner v-if="visit.patient" :patient="visit.patient" :token="visit.visit_no" :card="card" />

      <div class="page-head">
        <div>
          <h1 class="page-title">{{ t('triage.heading') }}</h1>
          <p class="page-intro">
            {{ t('triage.arrived', { time: formatTime(visit.opened_at) ?? '' }) }}
            <template v-if="visit.practitioner"> · {{ visit.practitioner.name }}</template>
            <template v-else-if="visit.department"> · {{ visit.department.name }}</template>
          </p>
        </div>
        <StatusBadge
          v-if="visit.triage.status === 'done' && visit.triage.priority"
          :label="t('triage.triaged', { priority: t(`triage.priority.${visit.triage.priority}`) })"
          :tone="priorityTone(visit.triage.priority)"
        />
        <StatusBadge v-else :label="t('triage.awaiting')" tone="warning" />
      </div>

      <div v-if="done" class="notice done" role="status">
        <p>{{ t('triage.done', { priority: t(`triage.priority.${visit.triage.priority ?? 'standard'}`) }) }}</p>
        <button type="button" class="big" @click="router.push({ name: 'triage-queue' })">{{ t('triage.next') }}</button>
      </div>

      <p v-if="visit.status !== 'active'" class="info">{{ t('triage.visitClosed') }}</p>

      <!-- 1. Vitals -->
      <form v-if="canRecord && !done" class="card-block" novalidate @submit.prevent="saveVitals">
        <h2>{{ t('triage.recordVitals') }}</h2>
        <p v-if="vitalsErrors._form" class="field-error" role="alert">{{ t(vitalsErrors._form) }}</p>
        <ApiErrorMessage v-if="vitalsError" :error="vitalsError" />

        <div class="grid">
          <div v-for="spec in VITALS.filter((v) => v.core)" :key="spec.key" class="field">
            <label :for="`vital-${spec.key}`">{{ t(`triage.fields.${spec.key}`) }}</label>
            <input
              :id="`vital-${spec.key}`"
              v-model="form.values[spec.key]"
              type="number"
              inputmode="decimal"
              :min="spec.min"
              :max="spec.max"
              :step="spec.step"
              :aria-invalid="fieldError(spec.key) ? 'true' : 'false'"
            />
            <p v-if="fieldError(spec.key)" class="field-error">{{ fieldError(spec.key) }}</p>
          </div>
          <label class="checkbox oxygen">
            <input v-model="form.on_supplemental_oxygen" type="checkbox" />
            {{ t('triage.fields.on_supplemental_oxygen') }}
          </label>
          <div class="field">
            <label for="vital-consciousness">{{ t('triage.fields.consciousness') }}</label>
            <select id="vital-consciousness" v-model="form.consciousness">
              <option value="">{{ t('triage.notAssessed') }}</option>
              <option v-for="c in CONSCIOUSNESS" :key="c" :value="c">{{ t(`triage.acvpu.${c}`) }}</option>
            </select>
          </div>
        </div>

        <details class="more">
          <summary>{{ t('triage.moreMeasurements') }}</summary>
          <div class="grid">
            <div v-for="spec in VITALS.filter((v) => !v.core)" :key="spec.key" class="field">
              <label :for="`vital-${spec.key}`">{{ t(`triage.fields.${spec.key}`) }}</label>
              <input
                :id="`vital-${spec.key}`"
                v-model="form.values[spec.key]"
                type="number"
                inputmode="decimal"
                :min="spec.min"
                :max="spec.max"
                :step="spec.step"
                :aria-invalid="fieldError(spec.key) ? 'true' : 'false'"
              />
              <p v-if="fieldError(spec.key)" class="field-error">{{ fieldError(spec.key) }}</p>
            </div>
          </div>
        </details>

        <div class="grid">
          <div class="field wide">
            <label for="vital-complaint">{{ t('triage.fields.chief_complaint') }}</label>
            <input id="vital-complaint" v-model="form.chief_complaint" maxlength="500" />
          </div>
          <div class="field wide">
            <label for="vital-notes">{{ t('triage.fields.notes') }}</label>
            <textarea id="vital-notes" v-model="form.notes" rows="2" maxlength="2000" />
          </div>
        </div>

        <button type="submit" class="big" :disabled="savingVitals">
          {{ savingVitals ? t('common.saving') : t('triage.saveVitals') }}
        </button>
      </form>

      <!-- 2. Result of the latest reading -->
      <section v-if="lastReading" class="card-block result" aria-labelledby="result-title" aria-live="polite">
        <h2 id="result-title">{{ t('triage.latestReading', { time: formatTime(lastReading.recorded_at) ?? '' }) }}</h2>
        <div class="badges">
          <StatusBadge
            :label="lastReading.early_warning_score !== null ? t('triage.newsLevel', { score: lastReading.early_warning_score, level: t(`triage.level.${lastReading.warning_level ?? 'low'}`) }) : t('triage.newsChild')"
            :tone="warningTone(lastReading.warning_level)"
          />
          <StatusBadge
            v-if="lastReading.suggested_priority"
            :label="t('triage.suggested', { priority: t(`triage.priority.${lastReading.suggested_priority}`) })"
            :tone="priorityTone(lastReading.suggested_priority)"
          />
        </div>
        <ul v-if="lastReading.flags.length" class="flags" role="list">
          <li v-for="flag in lastReading.flags" :key="flag.field + flag.message" :class="flag.severity">
            <strong>{{ t(`triage.severity.${flag.severity}`) }}</strong> {{ flag.message }}
          </li>
        </ul>
        <p v-else class="muted">{{ t('triage.noFlags') }}</p>
      </section>

      <!-- 3. Confirm priority -->
      <form v-if="canComplete && !done" class="card-block decide" novalidate @submit.prevent="submitTriage">
        <h2>{{ t('triage.setPriority') }}</h2>
        <p v-if="!hasVitals" class="info">{{ t('triage.vitalsFirst') }}</p>
        <template v-else>
          <p class="hint">{{ t('triage.scoreSupports') }}</p>
          <div class="priorities" role="radiogroup" :aria-label="t('triage.setPriority')">
            <label v-for="p in PRIORITIES" :key="p" class="priority" :class="[p, { chosen: priority === p }]">
              <input v-model="priority" type="radio" name="priority" :value="p" />
              <span>{{ t(`triage.priority.${p}`) }}</span>
              <small v-if="p === suggested">{{ t('triage.suggestedShort') }}</small>
            </label>
          </div>
          <div v-if="overrideNeeded" class="field">
            <label for="override-reason">{{ t('triage.overrideReason') }} *</label>
            <textarea
              id="override-reason"
              v-model="overrideReason"
              rows="2"
              maxlength="500"
              :aria-invalid="overrideMissing ? 'true' : 'false'"
            />
            <p v-if="overrideMissing" class="field-error">{{ t('triage.overrideRequired') }}</p>
          </div>
          <div class="field">
            <label for="triage-complaint">{{ t('triage.fields.chief_complaint') }}</label>
            <input id="triage-complaint" v-model="complaint" maxlength="500" />
          </div>
          <ApiErrorMessage v-if="triageError" :error="triageError" />
          <button type="submit" class="big" :disabled="savingTriage || !priority">
            {{ savingTriage ? t('common.saving') : t('triage.confirm') }}
          </button>
        </template>
      </form>

      <!-- History -->
      <section v-if="history.length" class="card-block" aria-labelledby="history-title">
        <h2 id="history-title">{{ t('triage.history') }}</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">{{ t('triage.columns.time') }}</th>
                <th scope="col">{{ t('triage.columns.rr') }}</th>
                <th scope="col">SpO₂</th>
                <th scope="col">{{ t('triage.columns.temp') }}</th>
                <th scope="col">{{ t('triage.columns.bp') }}</th>
                <th scope="col">{{ t('triage.columns.pulse') }}</th>
                <th scope="col">ACVPU</th>
                <th scope="col">NEWS2</th>
                <th scope="col">{{ t('triage.columns.by') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in history" :key="r.id">
                <td>{{ formatDateTime(r.recorded_at) }}</td>
                <td>{{ vitalValue(r, 'respiratory_rate') }}</td>
                <td>{{ vitalValue(r, 'spo2') }}{{ r.on_supplemental_oxygen ? ' O₂' : '' }}</td>
                <td>{{ vitalValue(r, 'temperature_c') }}</td>
                <td>{{ vitalValue(r, 'blood_pressure') }}</td>
                <td>{{ vitalValue(r, 'pulse_bpm') }}</td>
                <td>{{ r.consciousness ? t(`triage.acvpu.${r.consciousness}`) : '–' }}</td>
                <td>
                  <StatusBadge v-if="r.early_warning_score !== null" :label="String(r.early_warning_score)" :tone="warningTone(r.warning_level)" />
                  <span v-else>–</span>
                </td>
                <td>{{ r.recorded_by ?? '–' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.card-block {
  margin-bottom: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.card-block h2 {
  margin: 0 0 var(--space-3);
  font-size: 1.125rem;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: 0 var(--space-3);
}

.grid .wide {
  grid-column: 1 / -1;
}

.field input,
.field select {
  min-height: var(--touch-target-min);
  font-size: 1.125rem;
}

.oxygen {
  align-self: center;
}

.oxygen input {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
}

.more {
  margin: var(--space-2) 0 var(--space-3);
}

.more summary {
  cursor: pointer;
  font-weight: 650;
  color: var(--color-brand);
  min-height: var(--touch-target-min);
  display: flex;
  align-items: center;
}

.big {
  min-height: var(--touch-target-min);
  padding: 0 var(--space-5);
  font-size: 1.0625rem;
}

.result .badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.flags {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.flags li {
  padding: var(--space-1) var(--space-2);
  border-left: 4px solid var(--color-warning);
  border-radius: var(--radius);
  background: var(--color-warning-surface);
}

.flags li.critical {
  border-left-color: var(--color-alert);
  background: var(--color-alert-surface);
  color: var(--color-alert);
}

.priorities {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.priority {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-1);
  min-height: 4.5rem;
  border: 2px solid var(--color-border);
  border-radius: var(--radius-lg);
  font-size: 1.125rem;
  font-weight: 800;
  cursor: pointer;
}

.priority input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}

.priority:has(input:focus-visible) {
  outline: var(--focus-ring);
  outline-offset: var(--focus-offset);
}

.priority.emergency.chosen {
  border-color: var(--color-alert);
  background: var(--color-alert-surface);
  color: var(--color-alert);
}

.priority.urgent.chosen {
  border-color: var(--color-warning);
  background: var(--color-warning-surface);
  color: var(--color-warning);
}

.priority.standard.chosen {
  border-color: var(--color-brand);
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}

.priority small {
  font-size: 0.75rem;
  font-weight: 600;
}

.done {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.done p {
  margin: 0;
}

.muted {
  color: var(--color-text-muted);
}
</style>
