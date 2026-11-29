<script setup lang="ts">
/**
 * One lab order. Collect samples (after the wristband check and staff
 * confirmation), print specimen labels, enter results per test, or cancel.
 * Buttons come from the order's `allowed_actions`; flags and critical values
 * come from the backend.
 */
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { ApiError } from '@/api/client'
import {
  cancelLabOrder,
  collectSamples,
  getLabOrder,
  listLabTests,
  recordLabResults,
  type LabOrder,
  type LabOrderItem,
  type LabTest,
} from '@/api/lab'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import ProgressStepper from '@/components/ProgressStepper.vue'
import QrLabelSheet from '@/components/QrLabelSheet.vue'
import type { QrLabelItem } from '@/components/qrLabels'
import StatusBadge from '@/components/StatusBadge.vue'
import WorkflowStatusBadge from '@/components/WorkflowStatusBadge.vue'
import { buildResults, flagTone, isCriticalFlag, priorityTone, type ResultProblem, labLabel } from '@/domain/lab'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import LabPatientCheck from './LabPatientCheck.vue'

const props = defineProps<{ id: string }>()

const order = ref<LabOrder | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)
const notice = ref<string | null>(null)
/** A critical or abnormal save is shown as an alert, not as a green success. */
const noticeTone = ref<'ok' | 'warn'>('ok')

// Collect
const scanValue = ref<string | null>(null)
const chosen = ref<string[]>([])
const collecting = ref(false)
const collectError = ref<string | null>(null)

// Labels
const showLabels = ref(false)
const labelsReady = ref(false)

// Results
const catalogue = ref<Record<string, LabTest>>({})
const catalogueError = ref<unknown>(null)
const forms = reactive<Record<string, Record<string, string>>>({})
const notes = reactive<Record<string, string>>({})
const problems = reactive<Record<string, Record<string, ResultProblem | string>>>({})
const savingItem = ref<string | null>(null)
const resultError = ref<{ item: string; error: unknown } | null>(null)

// Cancel
const cancelling = ref(false)
const cancelReason = ref('')
const cancelBusy = ref(false)
const cancelError = ref<unknown>(null)

const can = (action: string) => order.value?.allowed_actions.includes(action) ?? false
const items = computed(() => order.value?.items ?? [])
const pendingItems = computed(() => items.value.filter((i) => i.status === 'pending'))
const collectedItems = computed(() => items.value.filter((i) => i.status === 'collected'))
const labelled = computed(() => items.value.filter((i) => i.specimen_label && i.status !== 'cancelled'))
const labelItems = computed<QrLabelItem[]>(() =>
  labelled.value.map((i) => ({ key: i.id, value: i.specimen_label as string, caption: `${i.specimen_label} · ${i.test.code}` })),
)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    order.value = await getLabOrder(props.id)
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

watch(() => props.id, () => {
  scanValue.value = null
  showLabels.value = false
  void load()
}, { immediate: true })

watch(pendingItems, (list) => {
  chosen.value = list.map((i) => i.id)
}, { immediate: true })

// Load the catalogue only when there is something to result.
watch(
  () => can('record_results') && collectedItems.value.length > 0,
  async (needed) => {
    if (!needed || Object.keys(catalogue.value).length) return
    try {
      const tests = await listLabTests()
      catalogue.value = Object.fromEntries(tests.map((test) => [test.code, test]))
    } catch (err) {
      catalogueError.value = err
    }
  },
  { immediate: true },
)

function formFor(item: LabOrderItem): Record<string, string> {
  forms[item.id] ??= {}
  return forms[item.id]!
}

async function collect(): Promise<void> {
  const current = order.value
  if (!current || !scanValue.value || !chosen.value.length || collecting.value) return
  collecting.value = true
  collectError.value = null
  notice.value = null
  try {
    const all = chosen.value.length === pendingItems.value.length
    order.value = await collectSamples(current.id, { ...(all ? {} : { items: chosen.value }), scan_value: scanValue.value })
    notice.value = t('lab.collect.done')
    noticeTone.value = 'ok'
    scanValue.value = null
    showLabels.value = true
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') {
      collectError.value = Object.values(err.fieldErrors)[0]?.[0] ?? t('lab.collect.refused')
    } else if (err instanceof ApiError && err.kind === 'forbidden') collectError.value = t('errors.forbidden')
    else collectError.value = t('errors.server')
  } finally {
    collecting.value = false
  }
}

async function saveResults(item: LabOrderItem): Promise<void> {
  const test = catalogue.value[item.test.code]
  if (!test || savingItem.value) return
  const built = buildResults(test.parameters, formFor(item))
  problems[item.id] = Object.fromEntries(Object.entries(built.problems).map(([k, v]) => [k, t(`lab.results.problem.${v}`)]))
  if (Object.keys(built.problems).length) return
  savingItem.value = item.id
  resultError.value = null
  notice.value = null
  try {
    order.value = await recordLabResults(item.id, built.results, notes[item.id]?.trim() || undefined)
    const saved = order.value.items?.find((i) => i.id === item.id)
    notice.value = saved?.has_critical ? t('lab.results.savedCritical') : saved?.has_abnormal ? t('lab.results.savedAbnormal') : t('lab.results.saved')
    noticeTone.value = saved?.has_critical || saved?.has_abnormal ? 'warn' : 'ok'
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') {
      problems[item.id] = Object.fromEntries(
        Object.entries(err.fieldErrors).map(([k, v]) => [k.replace(/^results\./, ''), v[0] ?? '']),
      )
    }
    resultError.value = { item: item.id, error: err }
  } finally {
    savingItem.value = null
  }
}

async function cancel(): Promise<void> {
  const current = order.value
  if (!current || !cancelReason.value.trim() || cancelBusy.value) return
  cancelBusy.value = true
  cancelError.value = null
  try {
    order.value = await cancelLabOrder(current.id, cancelReason.value.trim())
    cancelling.value = false
    notice.value = t('lab.cancel.done')
    noticeTone.value = 'ok'
  } catch (err) {
    cancelError.value = err
  } finally {
    cancelBusy.value = false
  }
}

function printLabels(): void {
  window.print()
}
</script>

<template>
  <section>
    <div :class="{ 'no-print': showLabels }">
      <RouterLink class="back-link" :to="{ name: 'lab-worklist' }">{{ t('lab.backToWorklist') }}</RouterLink>

      <p v-if="loading && !order" class="state-message" role="status">{{ t('common.loading') }}</p>
      <ApiErrorMessage v-else-if="loadError" :error="loadError">
        <button type="button" @click="load">{{ t('common.retry') }}</button>
      </ApiErrorMessage>

      <template v-else-if="order">
        <div class="page-head">
          <div>
            <h1 class="page-title">{{ order.order_no }}</h1>
            <p class="page-intro">
              <StatusBadge :label="labLabel('priority', order.priority)" :tone="priorityTone(order.priority)" />
              <WorkflowStatusBadge workflow="labOrder" :status="order.status" />
            </p>
          </div>
        </div>

        <p v-if="order.has_critical" class="critical-banner" role="alert">
          {{ t('lab.criticalBanner', { doctor: order.ordered_by ?? t('lab.theDoctor') }) }}
        </p>

        <PatientBanner v-if="order.patient" :patient="order.patient" :token="order.visit?.visit_no ?? null" />
        <div class="stepper"><ProgressStepper workflow="labOrder" :status="order.status" /></div>

        <dl class="definition-list">
          <dt>{{ t('lab.orderedBy') }}</dt>
          <dd>{{ order.ordered_by ?? t('common.none') }} · {{ formatDateTime(order.ordered_at) }}</dd>
          <dt>{{ t('lab.clinicalNotes') }}</dt>
          <dd>{{ order.clinical_notes || t('common.none') }}</dd>
          <template v-if="order.collected_at">
            <dt>{{ t('lab.collectedBy') }}</dt>
            <dd>{{ order.collected_by ?? t('common.none') }} · {{ formatDateTime(order.collected_at) }}</dd>
          </template>
          <template v-if="order.cancelled_at">
            <dt>{{ t('lab.cancel.cancelledAt') }}</dt>
            <dd>{{ formatDateTime(order.cancelled_at) }} · {{ order.cancellation_reason }}</dd>
          </template>
        </dl>

        <p v-if="notice" :class="noticeTone === 'ok' ? 'notice' : 'warning'" :role="noticeTone === 'ok' ? 'status' : 'alert'">{{ notice }}</p>

        <!-- 1. Collect samples: wristband check, staff confirm, then collect -->
        <section v-if="can('collect')" class="step" aria-labelledby="collect-title">
          <h2 id="collect-title">{{ t('lab.collect.title') }}</h2>
          <p class="hint">{{ t('lab.collect.hint') }}</p>
          <LabPatientCheck :order-id="order.id" id-prefix="lab-collect" @confirmed="(p) => (scanValue = p.value)" @reset="scanValue = null" />
          <template v-if="scanValue">
            <fieldset class="items">
              <legend>{{ t('lab.collect.which') }}</legend>
              <label v-for="item in pendingItems" :key="item.id" class="checkbox">
                <input v-model="chosen" type="checkbox" :value="item.id" />
                {{ item.test.name }} <span class="muted">({{ item.test.specimen_type ? labLabel('specimen', item.test.specimen_type) : '' }})</span>
              </label>
            </fieldset>
            <p v-if="collectError" class="warning" role="alert">{{ collectError }}</p>
            <button type="button" class="big" :disabled="collecting || !chosen.length" @click="collect">
              {{ collecting ? t('common.saving') : t('lab.collect.go', { count: chosen.length }) }}
            </button>
          </template>
        </section>

        <!-- Specimen labels -->
        <section v-if="labelled.length" class="step" aria-labelledby="labels-title">
          <h2 id="labels-title">{{ t('lab.labels.title') }}</h2>
          <ul class="labels">
            <li v-for="item in labelled" :key="item.id"><strong>{{ item.specimen_label }}</strong> · {{ item.test.name }}</li>
          </ul>
          <button v-if="!showLabels" type="button" class="secondary" @click="showLabels = true">{{ t('lab.labels.show') }}</button>
        </section>

        <!-- 2. Results, per test -->
        <section v-if="items.length" class="step" aria-labelledby="results-title">
          <h2 id="results-title">{{ t('lab.results.title') }}</h2>
          <ApiErrorMessage v-if="catalogueError" :error="catalogueError" />
          <article v-for="item in items" :key="item.id" class="test" :class="{ critical: item.has_critical }">
            <header>
              <h3>{{ item.test.name }} <span class="muted">{{ item.test.code }}</span></h3>
              <span class="muted">{{ labLabel('itemStatus', item.status) }}</span>
            </header>

            <table v-if="item.results.length">
              <thead>
                <tr>
                  <th scope="col">{{ t('lab.results.parameter') }}</th>
                  <th scope="col">{{ t('lab.results.value') }}</th>
                  <th scope="col">{{ t('lab.results.range') }}</th>
                  <th scope="col">{{ t('lab.results.flag') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="r in item.results" :key="r.parameter" :class="{ critical: isCriticalFlag(r.flag) }">
                  <td>{{ r.name }}</td>
                  <td><strong>{{ r.value }}</strong> {{ r.unit ?? '' }}</td>
                  <td>{{ r.reference_range ?? t('common.none') }}</td>
                  <td><StatusBadge :label="labLabel('flag', r.flag)" :tone="flagTone(r.flag)" /></td>
                </tr>
              </tbody>
            </table>
            <p v-if="item.result_notes" class="hint">{{ item.result_notes }}</p>
            <p v-if="item.resulted_at" class="muted">{{ item.resulted_by }} · {{ formatDateTime(item.resulted_at) }}</p>

            <form
              v-if="item.status === 'collected' && can('record_results') && catalogue[item.test.code]"
              class="result-form"
              novalidate
              @submit.prevent="saveResults(item)"
            >
              <div v-for="p in catalogue[item.test.code]!.parameters" :key="p.code" class="field">
                <label :for="`r-${item.id}-${p.code}`">
                  {{ p.name }}<template v-if="p.unit"> ({{ p.unit }})</template>
                </label>
                <select v-if="p.value_type === 'choice'" :id="`r-${item.id}-${p.code}`" v-model="formFor(item)[p.code]">
                  <option value="" disabled>{{ t('lab.results.choose') }}</option>
                  <option v-for="c in p.choices ?? []" :key="c" :value="c">{{ c }}</option>
                </select>
                <textarea v-else-if="p.value_type === 'text'" :id="`r-${item.id}-${p.code}`" v-model="formFor(item)[p.code]" rows="2" maxlength="500" />
                <input v-else :id="`r-${item.id}-${p.code}`" v-model="formFor(item)[p.code]" inputmode="decimal" autocomplete="off" />
                <p v-if="p.reference_range" class="hint">{{ t('lab.results.reference', { range: p.reference_range }) }}</p>
                <p v-if="problems[item.id]?.[p.code]" class="field-error">{{ problems[item.id]![p.code] }}</p>
              </div>
              <div class="field">
                <label :for="`r-${item.id}-notes`">{{ t('lab.results.notes') }}</label>
                <textarea :id="`r-${item.id}-notes`" v-model="notes[item.id]" rows="2" maxlength="2000" />
              </div>
              <ApiErrorMessage v-if="resultError?.item === item.id && !Object.keys(problems[item.id] ?? {}).length" :error="resultError.error" />
              <button type="submit" :disabled="savingItem !== null">{{ savingItem === item.id ? t('common.saving') : t('lab.results.save') }}</button>
            </form>
            <p v-else-if="item.status === 'pending'" class="muted">{{ t('lab.results.waitingSample') }}</p>
          </article>
        </section>

        <!-- Cancel -->
        <div v-if="can('cancel')" class="step">
          <button v-if="!cancelling" type="button" class="secondary" @click="cancelling = true">{{ t('lab.cancel.button') }}</button>
          <form v-else class="confirm-panel" @submit.prevent="cancel">
            <p class="confirm-title">{{ t('lab.cancel.confirm', { order: order.order_no }) }}</p>
            <div class="field">
              <label for="cancel-reason">{{ t('lab.cancel.reason') }}</label>
              <textarea id="cancel-reason" v-model="cancelReason" rows="2" maxlength="500" required />
            </div>
            <ApiErrorMessage v-if="cancelError" :error="cancelError" />
            <div class="confirm-buttons">
              <button type="submit" class="danger" :disabled="cancelBusy || !cancelReason.trim()">{{ cancelBusy ? t('common.saving') : t('lab.cancel.go') }}</button>
              <button type="button" class="secondary" :disabled="cancelBusy" @click="cancelling = false">{{ t('common.cancel') }}</button>
            </div>
          </form>
        </div>
      </template>
    </div>

    <!-- Specimen label print preview; only this part prints -->
    <section v-if="showLabels && labelItems.length" class="label-print" aria-labelledby="label-print-title">
      <div class="no-print">
        <h2 id="label-print-title">{{ t('lab.labels.printTitle') }}</h2>
        <p class="hint">{{ t('lab.labels.printHint') }}</p>
        <div class="buttons">
          <button type="button" class="big" :disabled="!labelsReady" @click="printLabels">{{ t('print.print') }}</button>
          <button type="button" class="secondary" @click="showLabels = false; labelsReady = false">{{ t('lab.labels.close') }}</button>
        </div>
      </div>
      <QrLabelSheet :items="labelItems" layout="thermal" :title="t('lab.labels.sheetTitle')" @ready="labelsReady = true" />
    </section>
  </section>
</template>

<style scoped>
.page-intro {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.stepper {
  margin: var(--space-3) 0 var(--space-4);
}

.critical-banner {
  margin: 0 0 var(--space-3);
  padding: var(--space-3);
  border-radius: var(--radius);
  background: var(--color-alert);
  color: #fff;
  font-weight: 800;
}

.step {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
  max-width: 52rem;
}

.step h2 {
  font-size: 1.125rem;
  margin-top: 0;
}

.items {
  display: grid;
  gap: var(--space-1);
  margin: var(--space-2) 0;
  padding: 0;
  border: 0;
}

.items legend {
  font-weight: 700;
  margin-bottom: var(--space-1);
}

.big {
  min-height: var(--touch-target-min);
}

.labels {
  padding-left: var(--space-4);
}

.test {
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.test.critical {
  border: 2px solid var(--color-alert);
}

.test header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-2);
}

.test h3 {
  margin: 0 0 var(--space-2);
  font-size: 1rem;
}

tr.critical td {
  color: var(--color-alert);
  font-weight: 700;
}

.result-form {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
  gap: var(--space-2) var(--space-3);
  align-items: start;
}

.result-form > button,
.result-form > :deep(.api-error) {
  grid-column: 1 / -1;
  justify-self: start;
}

.confirm-panel {
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
  max-width: 36rem;
}

.confirm-title {
  margin: 0 0 var(--space-2);
  font-weight: 700;
}

.label-print {
  margin-top: var(--space-4);
}

.muted {
  color: var(--color-text-muted);
}
</style>
