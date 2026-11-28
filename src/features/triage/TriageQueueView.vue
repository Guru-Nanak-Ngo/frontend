<script setup lang="ts">
/**
 * Nurse station: visits waiting for triage (GET /triage/queue), oldest
 * arrival first. Large touch targets. Scanning the patient's card opens the
 * same scan dialog as everywhere else (identity confirmation first).
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { listDepartments, type Department } from '@/api/departments'
import { getTriageQueue, type TriageVisit } from '@/api/triage'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useScanDialog } from '@/composables/useScanDialog'
import { minutesSince, priorityTone, warningTone } from '@/domain/triage'
import { t } from '@/i18n'
import { formatTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const REFRESH_MS = 60_000

const auth = useAuthStore()
const { openScanDialog } = useScanDialog()

const department = ref('')
const departments = ref<Department[]>([])
const visits = ref<TriageVisit[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const now = ref(Date.now())

const canScan = computed(() => auth.can('tags.scan'))
let timer: ReturnType<typeof setInterval> | undefined

async function load(silent = false): Promise<void> {
  if (!silent) loading.value = true
  error.value = null
  try {
    visits.value = await getTriageQueue(department.value || undefined)
    now.value = Date.now()
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

watch(department, () => load())

onMounted(async () => {
  void load()
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') void load(true)
  }, REFRESH_MS)
  if (auth.can('departments.view')) {
    try {
      departments.value = await listDepartments()
    } catch {
      // Filter stays hidden.
    }
  }
})

onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('triage.queueHeading') }}</h1>
        <p class="page-intro">{{ t('triage.queueIntro') }}</p>
      </div>
      <div class="buttons">
        <button v-if="canScan" type="button" class="big" @click="openScanDialog">{{ t('cards.scan.button') }}</button>
        <button type="button" class="secondary big" :disabled="loading" @click="load()">{{ t('reception.refresh') }}</button>
      </div>
    </div>

    <form v-if="departments.length" class="filters" @submit.prevent>
      <label>
        <span>{{ t('reception.department') }}</span>
        <select v-model="department">
          <option value="">{{ t('reception.allDepartments') }}</option>
          <option v-for="d in departments" :key="d.slug" :value="d.slug">{{ d.name }}</option>
        </select>
      </label>
    </form>

    <ApiErrorMessage v-if="error" :error="error">
      <button type="button" @click="load()">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="loading && !visits.length" class="state-message" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="!visits.length" class="state-message" role="status">{{ t('triage.queueEmpty') }}</p>

    <template v-else>
      <p class="total" role="status">{{ t('triage.waitingCount', { count: visits.length }) }}</p>
      <ul class="queue" role="list">
        <li v-for="visit in visits" :key="visit.id" class="item">
          <div class="who">
            <p class="name">{{ visit.patient?.full_name }}</p>
            <p class="muted">
              {{ visit.patient?.patient_no }} ·
              {{ visit.patient?.gender ? t(`patients.gender.${visit.patient.gender}`) : t('patients.banner.sexUnknown') }}
              <template v-if="visit.patient?.age !== null && visit.patient?.age !== undefined">
                · {{ t('patients.banner.age', { age: visit.patient.age }) }}
              </template>
            </p>
            <p v-if="visit.triage.chief_complaint" class="complaint">“{{ visit.triage.chief_complaint }}”</p>
          </div>
          <div class="when">
            <p class="wait">{{ t('triage.waiting', { min: minutesSince(visit.opened_at, now) ?? 0 }) }}</p>
            <p class="muted">
              {{ t('triage.arrived', { time: formatTime(visit.opened_at) ?? '' }) }}
              <template v-if="visit.practitioner"> · {{ visit.practitioner.name }}</template>
              <template v-else-if="visit.department"> · {{ visit.department.name }}</template>
            </p>
          </div>
          <div class="score">
            <template v-if="visit.triage.latest_vitals_at">
              <StatusBadge
                :label="
                  visit.triage.early_warning_score !== null
                    ? t('triage.news', { score: visit.triage.early_warning_score })
                    : t('triage.vitalsTaken')
                "
                :tone="warningTone(visit.triage.warning_level)"
              />
              <StatusBadge
                v-if="visit.triage.suggested_priority"
                :label="t('triage.suggested', { priority: t(`triage.priority.${visit.triage.suggested_priority}`) })"
                :tone="priorityTone(visit.triage.suggested_priority)"
              />
            </template>
            <span v-else class="muted">{{ t('triage.noVitals') }}</span>
          </div>
          <RouterLink class="button big" :to="{ name: 'visit-triage', params: { id: visit.id } }">
            {{ t('triage.open') }}
          </RouterLink>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.big {
  min-height: var(--touch-target-min);
  padding: 0 var(--space-4);
  font-size: 1.0625rem;
}

.queue {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.item {
  display: grid;
  grid-template-columns: minmax(14rem, 2fr) minmax(10rem, 1fr) minmax(10rem, 1fr) auto;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
}

.item p {
  margin: 0;
}

.name {
  font-size: 1.125rem;
  font-weight: 800;
  color: var(--color-brand-dark);
}

.complaint {
  font-style: italic;
}

.wait {
  font-weight: 700;
}

.score {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.muted {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.total {
  font-weight: 650;
  color: var(--color-brand-dark);
}

@media (max-width: 56rem) {
  .item {
    grid-template-columns: 1fr;
  }
}
</style>
