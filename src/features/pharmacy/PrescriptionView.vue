<script setup lang="ts">
/**
 * Pharmacy counter for one prescription (backend docs/pharmacy.md):
 * 1. confirm identity (scan the card, or confirm name and DOB if the patient
 *    has none); 2. adjust quantities, substitute or mark items not given;
 * 3. charge and collect payment when billing is on; 4. dispense; 5. print the
 *    labels. Buttons come from `allowed_actions`; a block shows
 *    `dispense_blocked_reason`. After a charge the charged plan is final.
 */
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { ApiError } from '@/api/client'
import { getVisitBill } from '@/api/billing'
import {
  cancelPrescription,
  chargePrescription,
  dispensePrescription,
  getPrescription,
  type Drug,
  type PlanItem,
  type Prescription,
  type PrescriptionItem,
} from '@/api/pharmacy'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { prescriptionTone } from '@/domain/pharmacy'
import BillPanel from '@/features/billing/BillPanel.vue'
import ReceiptSlip from '@/features/billing/ReceiptSlip.vue'
import { t } from '@/i18n'
import { formatDateTime, formatMoney } from '@/i18n/format'
import DrugPicker from './DrugPicker.vue'
import PharmacyCardCheck from './PharmacyCardCheck.vue'

interface PlanRow {
  quantity: string
  substitute: Drug | null
  note: string
  picking: boolean
}

const route = useRoute()

const rx = ref<Prescription | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const actionError = ref<unknown>(null)
const notice = ref<string | null>(null)
const busy = ref(false)
const identityOk = ref(false)
const noCard = ref(false)
const plan = ref<Record<string, PlanRow>>({})
const planErrors = ref<Record<string, string>>({})
const billId = ref<string | null>(null)
const cancelling = ref(false)
const cancelReason = ref('')
const cancelReasonMissing = ref(false)

const id = computed(() => String(route.params.id))
const can = (action: string) => rx.value?.allowed_actions.includes(action) ?? false
const open = computed(() => rx.value?.status === 'pending' || rx.value?.status === 'awaiting_payment')
/** The plan can change until the prescription is charged. */
const planEditable = computed(() => open.value && !rx.value?.charged_at)
const done = computed(() => rx.value?.status === 'dispensed' || rx.value?.status === 'partially_dispensed')
const givenItems = computed(() => rx.value?.items.filter((i) => i.status === 'dispensed') ?? [])

function resetPlan(next: Prescription): void {
  plan.value = Object.fromEntries(
    next.items.map((item) => [item.id, { quantity: item.quantity === null ? '' : String(item.quantity), substitute: null, note: '', picking: false }]),
  )
  planErrors.value = {}
}

async function findBill(next: Prescription): Promise<void> {
  if (!next.visit || !next.billing?.enabled || !next.charged_at) return
  try {
    billId.value = (await getVisitBill(next.visit.id)).id
  } catch {
    billId.value = null
  }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const next = await getPrescription(id.value)
    rx.value = next
    resetPlan(next)
    void findBill(next)
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

/** Only the items the pharmacist changed; the backend gives the rest as prescribed. */
function planItems(): PlanItem[] | null {
  if (!rx.value) return []
  const items: PlanItem[] = []
  const errors: Record<string, string> = {}
  for (const item of rx.value.items) {
    const row = plan.value[item.id]
    if (!row) continue
    const original = item.quantity === null ? '' : String(item.quantity)
    const changed = row.quantity !== original || row.substitute || row.note.trim()
    if (!changed) continue
    const qty = row.quantity.trim() === '' ? undefined : Number(row.quantity)
    if (qty !== undefined && (!Number.isInteger(qty) || qty < 0)) {
      errors[item.id] = t('pharmacy.counter.errors.quantity')
      continue
    }
    if ((qty === 0 || row.substitute) && !row.note.trim()) {
      errors[item.id] = t('pharmacy.counter.errors.note')
      continue
    }
    items.push({
      id: item.id,
      ...(row.substitute ? { drug: row.substitute.code } : {}),
      ...(qty !== undefined ? { quantity: qty } : {}),
      ...(row.note.trim() ? { note: row.note.trim() } : {}),
    })
  }
  planErrors.value = errors
  return Object.keys(errors).length ? null : items
}

/** `items.0.quantity` from the backend → that item's row. */
function mapPlanErrors(err: ApiError, sent: PlanItem[]): boolean {
  const errors: Record<string, string> = {}
  for (const [key, messages] of Object.entries(err.fieldErrors)) {
    const match = /^items\.(\d+)\./.exec(key)
    const itemId = match ? sent[Number(match[1])]?.id : undefined
    if (itemId && messages[0]) errors[itemId] = messages[0]
  }
  planErrors.value = errors
  return Object.keys(errors).length > 0
}

async function run(action: (items: PlanItem[]) => Promise<Prescription>, message: string): Promise<void> {
  if (busy.value || !identityOk.value) return
  const items = planEditable.value ? planItems() : []
  if (items === null) return
  busy.value = true
  actionError.value = null
  notice.value = null
  try {
    const next = await action(items)
    rx.value = next
    resetPlan(next)
    notice.value = message
  } catch (err) {
    if (!(err instanceof ApiError && err.kind === 'validation' && mapPlanErrors(err, items))) actionError.value = err
  } finally {
    busy.value = false
  }
}

function charge(): Promise<void> {
  return run(async (items) => {
    const result = await chargePrescription(id.value, items)
    billId.value = result.bill_id
    return result.prescription
  }, t('pharmacy.counter.charged'))
}

function dispense(): Promise<void> {
  return run((items) => dispensePrescription(id.value, items), t('pharmacy.counter.dispensed'))
}

async function cancel(): Promise<void> {
  cancelReasonMissing.value = !cancelReason.value.trim()
  if (cancelReasonMissing.value || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    rx.value = await cancelPrescription(id.value, cancelReason.value.trim())
    cancelling.value = false
    notice.value = t('pharmacy.counter.cancelled')
  } catch (err) {
    actionError.value = err
  } finally {
    busy.value = false
  }
}

async function onSettled(): Promise<void> {
  notice.value = t('pharmacy.counter.paid')
  rx.value = await getPrescription(id.value)
}

function pickSubstitute(item: PrescriptionItem, drug: Drug): void {
  const row = plan.value[item.id]
  if (!row) return
  row.substitute = drug
  row.picking = false
}

function printLabels(): void {
  window.print()
}

function itemTone(item: PrescriptionItem): 'success' | 'warning' | 'neutral' | 'alert' {
  if (item.status === 'dispensed') return 'success'
  if (item.status === 'not_dispensed') return 'alert'
  if (item.status === 'cancelled') return 'neutral'
  return 'warning'
}

watch(id, load)
onMounted(load)
</script>

<template>
  <section class="prescription">
    <RouterLink class="back-link no-print" :to="{ name: 'pharmacy-queue' }">{{ t('pharmacy.counter.back') }}</RouterLink>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="rx">
      <PatientBanner :patient="rx.patient" />
      <div class="page-head">
        <div>
          <h1 class="page-title">{{ rx.prescription_no }}</h1>
          <p class="page-intro">
            {{ t('pharmacy.queue.by', { name: rx.prescribed_by ?? '', time: formatDateTime(rx.prescribed_at) ?? '' }) }}
            <span v-if="rx.visit"> · {{ rx.visit.visit_no }}</span>
          </p>
          <p v-if="rx.notes" class="muted">{{ rx.notes }}</p>
        </div>
        <StatusBadge :label="t(`pharmacy.status.${rx.status}`)" :tone="prescriptionTone(rx.status)" />
      </div>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <ApiErrorMessage v-if="actionError" :error="actionError" />

      <!-- 1. Identity -->
      <div v-if="open" class="card step no-print">
        <h2>{{ t('pharmacy.counter.identity') }}</h2>
        <template v-if="!identityOk">
          <PharmacyCardCheck v-if="!noCard" :expected-patient-id="rx.patient.id" @confirmed="identityOk = true" @reset="identityOk = false" />
          <label class="checkbox">
            <input v-model="noCard" type="checkbox" />
            <span>{{ t('pharmacy.counter.noCard') }}</span>
          </label>
          <div v-if="noCard" class="confirm">
            <p>{{ t('pharmacy.counter.manualCheck') }}</p>
            <button type="button" @click="identityOk = true">{{ t('cards.scan.match') }}</button>
          </div>
        </template>
        <p v-else class="notice" role="status">{{ t('cards.scan.confirmed') }}</p>
      </div>

      <!-- 2. Items and the dispensing plan -->
      <div class="card step no-print">
        <h2>{{ t('pharmacy.counter.items') }}</h2>
        <p v-if="planEditable" class="hint">{{ t('pharmacy.counter.planHint') }}</p>
        <p v-else-if="open && rx.charged_at" class="hint">{{ t('pharmacy.counter.planLocked') }}</p>
        <div v-for="item in rx.items" :key="item.id" class="item" :class="{ invalid: planErrors[item.id] }">
          <div class="item-head">
            <strong>{{ item.drug_name }}</strong>
            <StatusBadge :label="t(`pharmacy.itemStatus.${item.status}`)" :tone="itemTone(item)" />
            <StatusBadge v-if="!item.in_catalogue" :label="t('doctor.prescribe.freeText')" tone="warning" />
            <StatusBadge
              v-else-if="item.drug && !item.drug.in_stock"
              :label="t('doctor.prescribe.outOfStock')"
              tone="alert"
            />
            <span v-else-if="item.drug" class="muted small">{{ t('doctor.prescribe.inStock', { n: item.drug.stock_quantity }) }}</span>
          </div>
          <p class="muted">
            {{ [item.dose, item.route, item.frequency ? t(`doctor.prescribe.frequencies.${item.frequency}`) : null, item.duration_days ? t('pharmacy.counter.days', { n: item.duration_days }) : null].filter(Boolean).join(' · ') }}
            · {{ t('pharmacy.counter.qty', { n: item.quantity ?? '–' }) }}
          </p>
          <p v-if="item.instructions" class="muted">{{ item.instructions }}</p>
          <p v-if="item.substitute" class="muted">{{ t('pharmacy.counter.substitutedWith', { name: item.substitute.display_name }) }}</p>
          <p v-if="item.quantity_dispensed !== null" class="muted">{{ t('pharmacy.counter.given', { n: item.quantity_dispensed }) }}</p>
          <p v-if="item.pharmacist_note" class="muted">{{ item.pharmacist_note }}</p>

          <div v-if="planEditable && item.in_catalogue && plan[item.id]" class="plan">
            <div class="field qty">
              <label :for="`plan-qty-${item.id}`">{{ t('pharmacy.counter.giveQty') }}</label>
              <input :id="`plan-qty-${item.id}`" v-model="plan[item.id]!.quantity" inputmode="numeric" />
            </div>
            <div class="field grow">
              <label :for="`plan-note-${item.id}`">{{ t('pharmacy.counter.note') }}</label>
              <input :id="`plan-note-${item.id}`" v-model="plan[item.id]!.note" maxlength="500" />
            </div>
            <button v-if="!plan[item.id]!.picking" type="button" class="secondary small" @click="plan[item.id]!.picking = true">
              {{ plan[item.id]!.substitute ? t('pharmacy.counter.changeSubstitute') : t('pharmacy.counter.substitute') }}
            </button>
            <p v-if="plan[item.id]!.substitute" class="substitute">
              {{ t('pharmacy.counter.willGive', { name: plan[item.id]!.substitute!.display_name }) }}
              <button type="button" class="secondary small" @click="plan[item.id]!.substitute = null">{{ t('pharmacy.counter.undoSubstitute') }}</button>
            </p>
            <DrugPicker v-if="plan[item.id]!.picking" :id="`plan-sub-${item.id}`" :label="t('pharmacy.counter.substituteSearch')" @pick="(d: Drug) => pickSubstitute(item, d)" />
          </div>
          <p v-if="planErrors[item.id]" class="field-error" role="alert">{{ planErrors[item.id] }}</p>
        </div>
        <p v-if="rx.billing?.enabled && rx.billing.amount_due > 0" class="due">
          {{ t('pharmacy.counter.amountDue', { amount: formatMoney(rx.billing.amount_due, 'KES') }) }}
        </p>
      </div>

      <!-- 3. Payment -->
      <BillPanel v-if="billId && rx.billing?.enabled" class="no-print" :bill-id="billId" @settled="onSettled">
        <template #receipt="{ bill }">
          <ReceiptSlip v-if="bill.payments?.some((p) => p.status === 'success')" :bill="bill" />
        </template>
      </BillPanel>

      <!-- Actions -->
      <div v-if="open" class="no-print">
        <p v-if="rx.dispense_blocked_reason" class="warning" role="status">{{ rx.dispense_blocked_reason }}</p>
        <p v-if="!identityOk && (can('charge') || can('dispense'))" class="hint">{{ t('pharmacy.counter.identityFirst') }}</p>
        <div class="buttons">
          <button v-if="can('charge')" type="button" :disabled="busy || !identityOk" @click="charge">{{ t('pharmacy.counter.charge') }}</button>
          <button v-if="can('dispense')" type="button" :disabled="busy || !identityOk" @click="dispense">{{ t('pharmacy.counter.dispense') }}</button>
          <button v-if="can('cancel') && !cancelling" type="button" class="danger" :disabled="busy" @click="cancelling = true">
            {{ t('pharmacy.counter.cancel') }}
          </button>
        </div>
        <form v-if="cancelling" class="card cancel" novalidate @submit.prevent="cancel">
          <div class="field">
            <label for="rx-cancel-reason">{{ t('pharmacy.counter.cancelReason') }}</label>
            <input id="rx-cancel-reason" v-model="cancelReason" maxlength="500" :aria-invalid="cancelReasonMissing" />
            <p v-if="cancelReasonMissing" class="field-error">{{ t('billing.panel.reasonRequired') }}</p>
          </div>
          <div class="buttons">
            <button type="submit" class="danger" :disabled="busy">{{ t('pharmacy.counter.confirmCancel') }}</button>
            <button type="button" class="secondary" :disabled="busy" @click="cancelling = false">{{ t('common.cancel') }}</button>
          </div>
        </form>
      </div>

      <!-- 5. Labels -->
      <div v-if="done && givenItems.length" class="labels-area">
        <button type="button" class="no-print" @click="printLabels">{{ t('pharmacy.counter.printLabels') }}</button>
        <div class="rx-labels">
          <div v-for="item in givenItems" :key="item.id" class="rx-label">
            <p class="label-drug">{{ item.substitute?.display_name ?? item.drug_name }}</p>
            <p>{{ [item.dose, item.frequency ? t(`doctor.prescribe.frequencies.${item.frequency}`) : null, item.duration_days ? t('pharmacy.counter.days', { n: item.duration_days }) : null].filter(Boolean).join(' · ') }}</p>
            <p v-if="item.instructions">{{ item.instructions }}</p>
            <p class="label-meta">{{ rx.patient.full_name }} · {{ rx.prescription_no }} · {{ t('pharmacy.counter.qty', { n: item.quantity_dispensed ?? item.quantity ?? '' }) }}</p>
          </div>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.prescription {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.step h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.confirm {
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
}

.item {
  margin: var(--space-2) 0;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.item.invalid {
  border-color: var(--color-alert);
}

.item p {
  margin: var(--space-1) 0 0;
}

.item-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.small {
  font-size: var(--font-size-sm);
}

.plan {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0 var(--space-2);
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px dashed var(--color-border);
}

.plan .field.qty {
  flex: 0 1 8rem;
}

.plan .field.grow {
  flex: 1 1 14rem;
}

.plan .drug-picker,
.plan .substitute {
  flex-basis: 100%;
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}

.due {
  font-weight: 800;
  text-align: right;
}

.rx-labels {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.rx-label {
  padding: var(--space-2) var(--space-3);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius-sm);
}

.rx-label p {
  margin: 0;
}

.label-drug {
  font-weight: 800;
}

.label-meta {
  margin-top: var(--space-1) !important;
  font-size: var(--font-size-sm);
}

@media print {
  :global(body *) {
    visibility: hidden;
  }

  .rx-labels,
  .rx-labels * {
    visibility: visible;
  }

  .rx-labels {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
  }

  .rx-label {
    break-inside: avoid;
    border-color: #000;
  }
}
</style>
