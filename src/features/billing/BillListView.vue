<script setup lang="ts">
/** Bills at the counter (GET /bills): unpaid first by default, search by bill number or patient. */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { Pagination } from '@/api/client'
import { listBills, type Bill } from '@/api/billing'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PaginationControls from '@/components/PaginationControls.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { formatDateTime, formatMoney } from '@/i18n/format'

const STATUSES = ['open', 'settled', ''] as const

const status = ref<string>('open')
const q = ref('')
const page = ref(1)
const bills = ref<Bill[]>([])
const pagination = ref<Pagination | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)

let searchTimer: ReturnType<typeof setTimeout> | undefined

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const result = await listBills({ status: status.value, q: q.value.trim() || undefined, page: page.value, per_page: 25 })
    bills.value = result.data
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

onMounted(load)
onBeforeUnmount(() => clearTimeout(searchTimer))
</script>

<template>
  <section class="bills">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('billing.list.heading') }}</h1>
        <p class="page-intro">{{ t('billing.list.intro') }}</p>
      </div>
    </div>

    <div class="filters">
      <div class="field">
        <label for="bills-status">{{ t('billing.list.show') }}</label>
        <select id="bills-status" v-model="status">
          <option v-for="s in STATUSES" :key="s" :value="s">{{ s ? t(`billing.status.${s}`) : t('billing.list.all') }}</option>
        </select>
      </div>
      <div class="field grow">
        <label for="bills-q">{{ t('billing.list.search') }}</label>
        <input id="bills-q" v-model="q" type="search" autocomplete="off" />
      </div>
    </div>

    <p v-if="loading && !bills.length" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!bills.length" class="state-message" role="status">{{ t('billing.list.empty') }}</p>

    <template v-else>
      <table class="bill-table">
        <thead>
          <tr>
            <th scope="col">{{ t('billing.receipt.bill') }}</th>
            <th scope="col">{{ t('billing.receipt.patient') }}</th>
            <th scope="col" class="num">{{ t('billing.panel.total') }}</th>
            <th scope="col" class="num">{{ t('billing.panel.balance') }}</th>
            <th scope="col">{{ t('billing.list.statusCol') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="bill in bills" :key="bill.id">
            <td>
              <RouterLink :to="{ name: 'bill', params: { id: bill.id } }">{{ bill.bill_no }}</RouterLink>
              <span v-if="bill.visit" class="muted"> · {{ bill.visit.visit_no }}</span>
            </td>
            <td>{{ bill.patient?.full_name }} <span class="muted">{{ bill.patient?.patient_no }}</span></td>
            <td class="num">{{ formatMoney(bill.total, bill.currency) }}</td>
            <td class="num"><strong>{{ formatMoney(bill.balance, bill.currency) }}</strong></td>
            <td>
              <StatusBadge :label="t(`billing.status.${bill.status}`)" :tone="bill.status === 'settled' ? 'success' : 'warning'" />
              <span v-if="bill.settled_at" class="muted small"> {{ formatDateTime(bill.settled_at) }}</span>
            </td>
          </tr>
        </tbody>
      </table>
      <PaginationControls v-if="pagination" :pagination="pagination" :disabled="loading" @change="(n: number) => { page = n; load() }" />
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
  flex: 1 1 18rem;
}

.bill-table {
  width: 100%;
  border-collapse: collapse;
}

.bill-table th,
.bill-table td {
  padding: var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
}

.bill-table .num {
  text-align: right;
  white-space: nowrap;
}

.small {
  font-size: var(--font-size-sm);
}
</style>
