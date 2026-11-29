<script setup lang="ts">
/**
 * Lab worklist (GET /lab-orders): open orders, STAT first, then oldest.
 * Scan a wristband to find the patient's open orders (identity confirmed
 * first). Refreshes every minute while the tab is visible.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import type { Pagination } from '@/api/client'
import { listLabOrders, type LabOrder, type LabScanResult } from '@/api/lab'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PaginationControls from '@/components/PaginationControls.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import WorkflowStatusBadge from '@/components/WorkflowStatusBadge.vue'
import { priorityTone, labLabel } from '@/domain/lab'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import LabPatientCheck from './LabPatientCheck.vue'

const REFRESH_MS = 60_000
const STATUSES = ['', 'ordered', 'sample_collected', 'in_progress', 'completed', 'cancelled'] as const
const PRIORITIES = ['', 'stat', 'urgent', 'routine'] as const

const auth = useAuthStore()
const router = useRouter()

const filters = reactive({ status: '' as string, priority: '' as string, date: '', q: '' })
const page = ref(1)
const orders = ref<LabOrder[]>([])
const pagination = ref<Pagination | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const scanOpen = ref(false)
const found = ref<LabScanResult | null>(null)

const canScan = computed(() => auth.can('lab_orders.collect') || auth.can('lab_orders.record_results'))
let timer: ReturnType<typeof setInterval> | undefined
let searchTimer: ReturnType<typeof setTimeout> | undefined

async function load(silent = false): Promise<void> {
  if (!silent) loading.value = true
  error.value = null
  try {
    const result = await listLabOrders({ ...filters, q: filters.q.trim(), page: page.value, per_page: 25 })
    orders.value = result.data
    pagination.value = result.pagination
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

function reload(): void {
  page.value = 1
  void load()
}

watch(() => [filters.status, filters.priority, filters.date], reload)
watch(
  () => filters.q,
  () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(reload, 300)
  },
)

function testNames(order: LabOrder): string {
  return (order.items ?? []).map((i) => i.test.code).join(', ')
}

function onConfirmed(payload: { result: LabScanResult }): void {
  found.value = payload.result
  // One open order: go straight to it. The order page asks for the scan again before collecting.
  const only = payload.result.open_orders.length === 1 ? payload.result.open_orders[0] : null
  if (only) void router.push({ name: 'lab-order', params: { id: only.id } })
}

onMounted(() => {
  void load()
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') void load(true)
  }, REFRESH_MS)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearTimeout(searchTimer)
})
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('lab.worklist.heading') }}</h1>
        <p class="page-intro">{{ t('lab.worklist.intro') }}</p>
      </div>
      <div class="buttons">
        <button v-if="canScan" type="button" class="big" :aria-expanded="scanOpen" @click="scanOpen = !scanOpen; found = null">
          {{ t('lab.worklist.scan') }}
        </button>
        <button type="button" class="secondary big" :disabled="loading" @click="load()">{{ t('reception.refresh') }}</button>
      </div>
    </div>

    <section v-if="scanOpen" class="scan-panel" aria-labelledby="lab-scan-title">
      <h2 id="lab-scan-title">{{ t('lab.worklist.scanTitle') }}</h2>
      <LabPatientCheck id-prefix="lab-find" @confirmed="onConfirmed" @reset="found = null" />
      <template v-if="found">
        <p v-if="!found.open_orders.length" class="state-message">{{ t('lab.worklist.noOpenOrders') }}</p>
        <ul v-else class="open-orders">
          <li v-for="o in found.open_orders" :key="o.id">
            <RouterLink :to="{ name: 'lab-order', params: { id: o.id } }">{{ o.order_no }}</RouterLink>
            <StatusBadge :label="labLabel('priority', o.priority)" :tone="priorityTone(o.priority)" />
            <span>{{ o.tests.map((x) => x.name).join(', ') }}</span>
          </li>
        </ul>
      </template>
    </section>

    <form class="filters" role="search" @submit.prevent>
      <label class="search">
        <span>{{ t('lab.worklist.search') }}</span>
        <input v-model="filters.q" type="search" maxlength="60" autocomplete="off" />
      </label>
      <label>
        <span>{{ t('lab.worklist.status') }}</span>
        <select v-model="filters.status">
          <option v-for="s in STATUSES" :key="s" :value="s">{{ s ? t(`status.labOrder.${s}`) : t('lab.worklist.open') }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('lab.worklist.priority') }}</span>
        <select v-model="filters.priority">
          <option v-for="p in PRIORITIES" :key="p" :value="p">{{ p ? labLabel('priority', p) : t('lab.worklist.anyPriority') }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('lab.worklist.date') }}</span>
        <input v-model="filters.date" type="date" />
      </label>
    </form>

    <ApiErrorMessage v-if="error" :error="error">
      <button type="button" @click="load()">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="loading && !orders.length" class="state-message" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="!orders.length" class="state-message" role="status">{{ t('lab.worklist.empty') }}</p>

    <template v-else>
      <div class="table-wrap">
        <table :aria-busy="loading">
          <thead>
            <tr>
              <th scope="col">{{ t('lab.worklist.priority') }}</th>
              <th scope="col">{{ t('lab.order') }}</th>
              <th scope="col">{{ t('lab.patient') }}</th>
              <th scope="col">{{ t('lab.tests') }}</th>
              <th scope="col">{{ t('lab.worklist.status') }}</th>
              <th scope="col">{{ t('lab.orderedAt') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="o in orders" :key="o.id" :class="{ critical: o.has_critical }">
              <td><StatusBadge :label="labLabel('priority', o.priority)" :tone="priorityTone(o.priority)" /></td>
              <td>
                <RouterLink :to="{ name: 'lab-order', params: { id: o.id } }">{{ o.order_no }}</RouterLink>
                <StatusBadge v-if="o.has_critical" :label="t('lab.critical')" tone="alert" />
                <StatusBadge v-else-if="o.has_abnormal" :label="t('lab.abnormal')" tone="warning" />
              </td>
              <td>
                <template v-if="o.patient">{{ o.patient.full_name }} <span class="muted">· {{ o.patient.patient_no }}</span></template>
              </td>
              <td>{{ testNames(o) }}</td>
              <td><WorkflowStatusBadge workflow="labOrder" :status="o.status" /></td>
              <td>{{ formatDateTime(o.ordered_at) }}<span v-if="o.ordered_by" class="muted"> · {{ o.ordered_by }}</span></td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationControls v-if="pagination" :pagination="pagination" :disabled="loading" @change="(p: number) => { page = p; load() }" />
    </template>
  </section>
</template>

<style scoped>
.big {
  min-height: var(--touch-target-min);
}

.scan-panel {
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  border-radius: var(--radius);
  background: var(--color-surface-muted);
  max-width: 44rem;
}

.scan-panel h2 {
  font-size: 1.0625rem;
  margin-top: 0;
}

.open-orders {
  display: grid;
  gap: var(--space-2);
  padding: 0;
  list-style: none;
}

.open-orders li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

tr.critical td:first-child {
  box-shadow: inset 4px 0 0 var(--color-alert);
}

.muted {
  color: var(--color-text-muted);
}
</style>
