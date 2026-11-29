<script setup lang="ts">
/**
 * One visit bill: lines, totals, and the counter payments the viewer may take
 * (`allowed_actions`: pay_mpesa, pay_cash, waive). M-Pesa sends a prompt for
 * the whole balance; the bill is polled until it's settled or the prompt
 * ends. A waiver needs a reason. The slot `receipt` is shown once settled.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { getBill, payBillCash, payBillMpesa, waiveBill, type Bill, type BillPayment } from '@/api/billing'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { formatKenyanPhone, isKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDateTime, formatMoney } from '@/i18n/format'

const POLL_MS = 4000

const props = defineProps<{ billId: string }>()
const emit = defineEmits<{ changed: [bill: Bill]; settled: [bill: Bill] }>()

const bill = ref<Bill | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const actionError = ref<unknown>(null)
const conflict = ref(false)
const notice = ref<string | null>(null)
const mode = ref<'mpesa' | 'cash' | 'waive' | null>(null)
const phone = ref('')
const phoneError = ref<string | null>(null)
const cashReference = ref('')
const waiveReason = ref('')
const reasonError = ref(false)
const busy = ref(false)

let pollTimer: ReturnType<typeof setTimeout> | undefined

const can = (action: string) => bill.value?.allowed_actions.includes(action) ?? false
const pendingMpesa = computed<BillPayment | null>(
  () => bill.value?.payments?.find((p) => p.method === 'mpesa' && p.status === 'pending') ?? null,
)
const money = (amount: number) => formatMoney(amount, bill.value?.currency ?? 'KES')

function adopt(next: Bill): void {
  const wasOpen = bill.value?.status === 'open'
  bill.value = next
  emit('changed', next)
  if (wasOpen && next.status === 'settled') {
    notice.value = t('billing.panel.settled')
    emit('settled', next)
  }
  schedulePoll()
}

function schedulePoll(): void {
  clearTimeout(pollTimer)
  if (pendingMpesa.value) pollTimer = setTimeout(() => void refresh(), POLL_MS)
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const next = await getBill(props.billId)
    bill.value = next
    phone.value = formatKenyanPhone(next.patient?.phone) ?? ''
    schedulePoll()
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

async function refresh(): Promise<void> {
  try {
    adopt(await getBill(props.billId))
  } catch (err) {
    actionError.value = err
  }
}

async function run(action: () => Promise<{ bill: Bill }>, message: string): Promise<void> {
  if (busy.value) return
  busy.value = true
  actionError.value = null
  conflict.value = false
  notice.value = null
  try {
    const result = await action()
    notice.value = message
    mode.value = null
    adopt(result.bill)
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'conflict') conflict.value = true
    else actionError.value = err
  } finally {
    busy.value = false
  }
}

function payMpesa(): void {
  phoneError.value = null
  if (phone.value.trim() && !isKenyanPhone(phone.value)) {
    phoneError.value = t('billing.panel.phoneInvalid')
    return
  }
  void run(() => payBillMpesa(props.billId, phone.value.trim() || undefined), t('billing.panel.mpesaSent'))
}

function payCash(): void {
  void run(() => payBillCash(props.billId, cashReference.value.trim() || undefined), t('billing.panel.cashDone'))
}

function waive(): void {
  reasonError.value = !waiveReason.value.trim()
  if (reasonError.value) return
  void run(() => waiveBill(props.billId, waiveReason.value.trim()), t('billing.panel.waived'))
}

function paymentLabel(p: BillPayment): string {
  return t(`billing.method.${p.method}`)
}

function paymentTone(p: BillPayment): 'success' | 'warning' | 'alert' | 'neutral' {
  if (p.status === 'success') return 'success'
  if (p.status === 'pending') return 'warning'
  if (p.status === 'failed' || p.status === 'cancelled' || p.status === 'timeout') return 'alert'
  return 'neutral'
}

watch(() => props.billId, load, { immediate: true })
onBeforeUnmount(() => clearTimeout(pollTimer))

defineExpose({ refresh })
</script>

<template>
  <section class="bill-panel card" aria-labelledby="bill-title">
    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="bill">
      <div class="head">
        <h2 id="bill-title">{{ t('billing.panel.title', { no: bill.bill_no }) }}</h2>
        <StatusBadge :label="t(`billing.status.${bill.status}`)" :tone="bill.status === 'settled' ? 'success' : bill.status === 'open' ? 'warning' : 'neutral'" />
      </div>
      <p v-if="bill.patient" class="muted">
        {{ bill.patient.full_name }} · {{ bill.patient.patient_no }}<span v-if="bill.visit"> · {{ bill.visit.visit_no }}</span>
      </p>

      <table v-if="bill.items?.length" class="lines">
        <thead>
          <tr>
            <th scope="col">{{ t('billing.panel.item') }}</th>
            <th scope="col" class="num">{{ t('billing.panel.qty') }}</th>
            <th scope="col" class="num">{{ t('billing.panel.price') }}</th>
            <th scope="col" class="num">{{ t('billing.panel.amount') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in bill.items" :key="item.id" :class="{ paid: item.paid }">
            <td>
              {{ item.description }}
              <span class="muted small"> · {{ t(`billing.category.${item.category}`) }}</span>
              <span v-if="item.paid" class="muted small"> · {{ t('billing.panel.paidLine') }}</span>
            </td>
            <td class="num">{{ item.quantity }}</td>
            <td class="num">{{ money(item.unit_price) }}</td>
            <td class="num">{{ money(item.amount) }}</td>
          </tr>
        </tbody>
      </table>

      <dl class="totals">
        <div><dt>{{ t('billing.panel.total') }}</dt><dd>{{ money(bill.total) }}</dd></div>
        <div v-if="bill.paid"><dt>{{ t('billing.panel.paid') }}</dt><dd>{{ money(bill.paid) }}</dd></div>
        <div v-if="bill.waived"><dt>{{ t('billing.panel.waivedAmount') }}</dt><dd>{{ money(bill.waived) }}</dd></div>
        <div class="balance"><dt>{{ t('billing.panel.balance') }}</dt><dd>{{ money(bill.balance) }}</dd></div>
      </dl>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <p v-if="conflict" class="warning" role="alert">{{ t('billing.panel.mpesaInProgress') }}</p>
      <ApiErrorMessage v-if="actionError" :error="actionError" />

      <div v-if="pendingMpesa" class="info" role="status" aria-live="polite">
        <p><strong>{{ t('billing.panel.waitingMpesa', { amount: money(pendingMpesa.amount) }) }}</strong></p>
        <p class="hint">{{ t('billing.panel.waitingHint') }}</p>
      </div>

      <template v-else-if="bill.balance > 0 && bill.allowed_actions.length">
        <div class="buttons">
          <button v-if="can('pay_mpesa')" type="button" :class="{ secondary: mode !== 'mpesa' }" @click="mode = 'mpesa'">{{ t('billing.panel.mpesa') }}</button>
          <button v-if="can('pay_cash')" type="button" :class="{ secondary: mode !== 'cash' }" @click="mode = 'cash'">{{ t('billing.panel.cash') }}</button>
          <button v-if="can('waive')" type="button" :class="{ secondary: mode !== 'waive' }" @click="mode = 'waive'">{{ t('billing.panel.waive') }}</button>
        </div>

        <form v-if="mode === 'mpesa'" class="pay-form" novalidate @submit.prevent="payMpesa">
          <div class="field">
            <label for="bill-phone">{{ t('billing.panel.phone') }}</label>
            <input id="bill-phone" v-model="phone" type="tel" inputmode="tel" :aria-invalid="Boolean(phoneError)" />
            <p v-if="phoneError" class="field-error">{{ phoneError }}</p>
          </div>
          <button type="submit" :disabled="busy">{{ t('billing.panel.sendPrompt', { amount: money(bill.balance) }) }}</button>
        </form>

        <form v-if="mode === 'cash'" class="pay-form" novalidate @submit.prevent="payCash">
          <div class="field">
            <label for="bill-ref">{{ t('billing.panel.reference') }}</label>
            <input id="bill-ref" v-model="cashReference" maxlength="50" />
          </div>
          <button type="submit" :disabled="busy">{{ t('billing.panel.recordCash', { amount: money(bill.balance) }) }}</button>
        </form>

        <form v-if="mode === 'waive'" class="pay-form" novalidate @submit.prevent="waive">
          <div class="field">
            <label for="bill-waive">{{ t('billing.panel.waiveReason') }}</label>
            <input id="bill-waive" v-model="waiveReason" maxlength="500" :aria-invalid="reasonError" />
            <p v-if="reasonError" class="field-error">{{ t('billing.panel.reasonRequired') }}</p>
          </div>
          <button type="submit" class="danger" :disabled="busy">{{ t('billing.panel.confirmWaive', { amount: money(bill.balance) }) }}</button>
        </form>
      </template>
      <p v-else-if="bill.balance > 0" class="hint">{{ t('billing.panel.cannotCollect') }}</p>

      <div v-if="bill.payments?.length" class="payments">
        <h3>{{ t('billing.panel.payments') }}</h3>
        <ul role="list">
          <li v-for="p in bill.payments" :key="p.id">
            <StatusBadge :label="`${paymentLabel(p)} · ${t(`billing.paymentStatus.${p.status}`)}`" :tone="paymentTone(p)" />
            {{ money(p.amount) }}
            <span v-if="p.mpesa_receipt" class="muted"> · {{ p.mpesa_receipt }}</span>
            <span v-if="p.reference" class="muted"> · {{ p.reference }}</span>
            <span class="muted"> · {{ formatDateTime(p.paid_at ?? p.created_at) }}</span>
            <span v-if="p.result_desc && p.status !== 'success'" class="muted"> · {{ p.result_desc }}</span>
          </li>
        </ul>
      </div>

      <slot name="receipt" :bill="bill" />
    </template>
  </section>
</template>

<style scoped>
.head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.head h2 {
  margin: 0;
  font-size: var(--font-size-lg);
}

.lines {
  width: 100%;
  margin: var(--space-3) 0;
  border-collapse: collapse;
}

.lines th,
.lines td {
  padding: var(--space-1) var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
}

.lines .num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.lines tr.paid {
  color: var(--color-text-muted);
}

.small {
  font-size: var(--font-size-sm);
}

.totals {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-2) var(--space-4);
  margin: 0 0 var(--space-3);
}

.totals dt {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.totals dd {
  margin: 0;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.totals .balance dd {
  font-size: var(--font-size-xl);
  color: var(--color-brand-dark);
}

.pay-form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2) var(--space-3);
  margin-top: var(--space-3);
}

.pay-form .field {
  flex: 1 1 16rem;
  margin: 0;
}

.payments h3 {
  margin: var(--space-3) 0 var(--space-1);
  font-size: var(--font-size-base);
}

.payments ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.payments li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  margin-bottom: var(--space-1);
}
</style>
