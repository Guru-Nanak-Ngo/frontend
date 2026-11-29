<script setup lang="ts">
/**
 * Pharmacy queue (GET /prescriptions): open prescriptions, oldest first, with
 * the amount due and why dispensing is blocked. Scan a card to find the
 * patient's prescriptions (identity confirmed first). Refreshes every 20 s.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import type { Pagination } from '@/api/client'
import { listPrescriptions, type Prescription } from '@/api/pharmacy'
import type { ScanResult } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PaginationControls from '@/components/PaginationControls.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { prescriptionTone } from '@/domain/pharmacy'
import { t } from '@/i18n'
import { formatDateTime, formatMoney } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import PharmacyCardCheck from './PharmacyCardCheck.vue'

const REFRESH_MS = 20_000
const STATUSES = ['', 'pending', 'awaiting_payment', 'dispensed', 'partially_dispensed', 'cancelled'] as const

const auth = useAuthStore()
const router = useRouter()

const status = ref<string>('')
const q = ref('')
const page = ref(1)
const prescriptions = ref<Prescription[]>([])
const pagination = ref<Pagination | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const scanOpen = ref(false)
const scanned = ref<ScanResult | null>(null)

const canScan = computed(() => auth.can('tags.scan'))
const forPatient = computed(() =>
  scanned.value?.patient ? prescriptions.value.filter((p) => p.patient.id === scanned.value!.patient!.id) : [],
)

let timer: ReturnType<typeof setInterval> | undefined
let searchTimer: ReturnType<typeof setTimeout> | undefined

async function load(silent = false): Promise<void> {
  if (!silent) loading.value = true
  error.value = null
  try {
    const result = await listPrescriptions({ status: status.value, q: q.value.trim() || undefined, page: page.value, per_page: 25 })
    prescriptions.value = result.data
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

watch(status, reload)
watch(q, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(reload, 300)
})

function onConfirmed(result: ScanResult): void {
  scanned.value = result
  const mine = prescriptions.value.filter((p) => p.patient.id === result.patient?.id)
  if (mine.length === 1) void router.push({ name: 'prescription', params: { id: mine[0]!.id } })
}

function drugs(p: Prescription): string {
  return p.items.map((i) => i.drug_name).join(', ')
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
  <section class="pharmacy-queue">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('pharmacy.queue.heading') }}</h1>
        <p class="page-intro">{{ t('pharmacy.queue.intro') }}</p>
      </div>
      <div class="buttons">
        <button v-if="canScan" type="button" @click="scanOpen = !scanOpen; scanned = null">{{ t('pharmacy.queue.scan') }}</button>
        <RouterLink v-if="auth.can('pharmacy.view')" class="button secondary" :to="{ name: 'drug-catalogue' }">{{ t('pharmacy.queue.catalogue') }}</RouterLink>
      </div>
    </div>

    <div v-if="scanOpen" class="card">
      <PharmacyCardCheck id-prefix="rxq-scan" @confirmed="onConfirmed" @reset="scanned = null" />
      <template v-if="scanned?.patient">
        <p v-if="!forPatient.length" class="hint">{{ t('pharmacy.queue.noneForPatient') }}</p>
        <ul v-else class="found" role="list">
          <li v-for="p in forPatient" :key="p.id">
            <RouterLink :to="{ name: 'prescription', params: { id: p.id } }">{{ p.prescription_no }}</RouterLink>
            · {{ drugs(p) }}
          </li>
        </ul>
      </template>
    </div>

    <div class="filters">
      <div class="field">
        <label for="rxq-status">{{ t('pharmacy.queue.status') }}</label>
        <select id="rxq-status" v-model="status">
          <option v-for="s in STATUSES" :key="s" :value="s">{{ s ? t(`pharmacy.status.${s}`) : t('pharmacy.queue.open') }}</option>
        </select>
      </div>
      <div class="field grow">
        <label for="rxq-q">{{ t('pharmacy.queue.search') }}</label>
        <input id="rxq-q" v-model="q" type="search" autocomplete="off" />
      </div>
    </div>

    <p v-if="loading && !prescriptions.length" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load()">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!prescriptions.length" class="state-message" role="status">{{ t('pharmacy.queue.empty') }}</p>

    <template v-else>
      <ul class="rows" role="list">
        <li v-for="p in prescriptions" :key="p.id" class="row card">
          <div class="main">
            <p class="title">
              <RouterLink :to="{ name: 'prescription', params: { id: p.id } }">{{ p.prescription_no }}</RouterLink>
              · {{ p.patient.full_name }} <span class="muted">({{ p.patient.patient_no }})</span>
            </p>
            <p class="muted">{{ drugs(p) }}</p>
            <p class="muted small">{{ t('pharmacy.queue.by', { name: p.prescribed_by ?? '', time: formatDateTime(p.prescribed_at) ?? '' }) }}</p>
            <p v-if="p.dispense_blocked_reason" class="blocked-reason">{{ p.dispense_blocked_reason }}</p>
          </div>
          <div class="side">
            <StatusBadge :label="t(`pharmacy.status.${p.status}`)" :tone="prescriptionTone(p.status)" />
            <p v-if="p.billing?.enabled && p.billing.amount_due > 0" class="due">{{ formatMoney(p.billing.amount_due, 'KES') }}</p>
          </div>
        </li>
      </ul>
      <PaginationControls v-if="pagination" :pagination="pagination" @change="(n: number) => { page = n; load() }" />
    </template>
  </section>
</template>

<style scoped>
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-3);
}

.filters .field.grow {
  flex: 1 1 16rem;
}

.rows {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.row {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin: 0;
}

.row p {
  margin: 0;
}

.title {
  font-weight: 700;
}

.small {
  font-size: var(--font-size-sm);
}

.blocked-reason {
  color: var(--color-warning);
  font-size: var(--font-size-sm);
  font-weight: 650;
}

.side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-1);
}

.due {
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.found {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-4);
}
</style>
