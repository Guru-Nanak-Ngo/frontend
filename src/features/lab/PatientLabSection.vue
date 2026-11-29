<script setup lang="ts">
/**
 * Patient record → Lab: orders and results (newest first), and for doctors
 * "Order lab tests" on the patient's active visit. Critical results stand out.
 */
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { listPatientLabOrders, type LabOrder } from '@/api/lab'
import { listPatientVisits, type Visit } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import WorkflowStatusBadge from '@/components/WorkflowStatusBadge.vue'
import { flagTone, isCriticalFlag, labLabel } from '@/domain/lab'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import LabOrderForm from './LabOrderForm.vue'

/** `consultationId` links new orders to the doctor's consultation. */
const props = defineProps<{ patientId: string; consultationId?: string }>()

const auth = useAuthStore()
const orders = ref<LabOrder[]>([])
const activeVisit = ref<Visit | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const ordering = ref(false)
const notice = ref<string | null>(null)

const canOrder = computed(() => auth.can('lab_orders.create'))

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    orders.value = await listPatientLabOrders(props.patientId)
    if (canOrder.value && auth.can('visits.view')) {
      activeVisit.value = (await listPatientVisits(props.patientId)).find((v) => v.status === 'active') ?? null
    }
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

function onOrdered(order: LabOrder): void {
  ordering.value = false
  notice.value = t('lab.orderForm.sent', { order: order.order_no })
  void load()
}

onMounted(load)
</script>

<template>
  <section class="lab-section" aria-labelledby="lab-section-title">
    <div class="head">
      <h2 id="lab-section-title">{{ t('lab.section.title') }}</h2>
      <button v-if="canOrder && activeVisit && !ordering" type="button" @click="ordering = true; notice = null">
        {{ t('lab.orderForm.open') }}
      </button>
    </div>
    <p v-if="canOrder && !loading && !activeVisit && !error" class="hint">{{ t('lab.orderForm.noVisit') }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>

    <LabOrderForm
      v-if="ordering && activeVisit"
      :visit-id="activeVisit.id"
      :consultation-id="props.consultationId"
      @done="onOrdered"
      @cancel="ordering = false"
    />

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!orders.length" class="state-message">{{ t('lab.section.empty') }}</p>

    <article v-for="o in orders" v-else :key="o.id" class="order" :class="{ critical: o.has_critical }">
      <header>
        <RouterLink :to="{ name: 'lab-order', params: { id: o.id } }">{{ o.order_no }}</RouterLink>
        <WorkflowStatusBadge workflow="labOrder" :status="o.status" />
        <StatusBadge v-if="o.has_critical" :label="t('lab.critical')" tone="alert" />
        <StatusBadge v-else-if="o.has_abnormal" :label="t('lab.abnormal')" tone="warning" />
        <span class="muted">{{ formatDateTime(o.ordered_at) }}<template v-if="o.ordered_by"> · {{ o.ordered_by }}</template></span>
      </header>
      <ul class="results">
        <li v-for="item in o.items ?? []" :key="item.id">
          <strong>{{ item.test.name }}</strong>
          <template v-if="item.results.length">:
            <span v-for="r in item.results" :key="r.parameter" class="result" :class="{ crit: isCriticalFlag(r.flag) }">
              {{ r.name }} {{ r.value }} {{ r.unit ?? '' }}
              <StatusBadge v-if="r.flag !== 'normal'" :label="labLabel('flag', r.flag)" :tone="flagTone(r.flag)" />
            </span>
          </template>
          <span v-else class="muted"> · {{ labLabel('itemStatus', item.status) }}</span>
        </li>
      </ul>
    </article>
  </section>
</template>

<style scoped>
.lab-section {
  margin-top: var(--space-5);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}

.head h2 {
  margin: 0;
}

.order {
  margin-top: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.order.critical {
  border: 2px solid var(--color-alert);
}

.order header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.results {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-4);
}

.result {
  margin-right: var(--space-2);
}

.result.crit {
  color: var(--color-alert);
  font-weight: 700;
}

.muted {
  color: var(--color-text-muted);
}
</style>
