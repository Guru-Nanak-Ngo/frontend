<script setup lang="ts">
/**
 * Reception checkout (backend docs/reception-checkout.md): scan the card,
 * preview what's still open, take payment for an unpaid bill (the preview
 * runs again after payment), confirm the patient, check out, then collect the
 * card. Without a card: search the visit and check out by visit. Every
 * checkout re-checks live data on the server.
 */
import { computed, ref } from 'vue'
import { ApiError } from '@/api/client'
import { getVisitBill } from '@/api/billing'
import {
  checkoutVisit,
  confirmCheckoutScan,
  listVisits,
  previewCheckoutScan,
  type CheckoutDone,
  type CheckoutPreview,
  type VisitDetail,
} from '@/api/visits'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import QrScanInput from '@/components/QrScanInput.vue'
import BillPanel from '@/features/billing/BillPanel.vue'
import { t } from '@/i18n'
import { formatDateTime, formatMoney } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const scannedValue = ref<string | null>(null)
const preview = ref<CheckoutPreview | null>(null)
const done = ref<{ cards: string[]; visitNo: string; name: string } | null>(null)
const problem = ref<string | null>(null)
const error = ref<unknown>(null)
const busy = ref(false)
const identityOk = ref(false)
const reason = ref('')
const payingBill = ref<string | null>(null)

// Manual fallback (no card).
const manual = ref(false)
const search = ref('')
const visits = ref<VisitDetail[]>([])
const searching = ref(false)
const searchError = ref<unknown>(null)
const manualVisit = ref<VisitDetail | null>(null)
const manualBillId = ref<string | null>(null)

const canCheckout = computed(() => auth.can('visits.checkout'))
const unpaid = computed(() => preview.value?.blockers.find((b) => b.code === 'unpaid_bill') ?? null)

function reset(): void {
  scannedValue.value = null
  preview.value = null
  problem.value = null
  error.value = null
  identityOk.value = false
  reason.value = ''
  payingBill.value = null
}

function scanProblem(err: unknown): string | null {
  if (err instanceof ApiError && err.kind === 'not_found') return t('checkout.errors.unknownCard')
  if (err instanceof ApiError && err.kind === 'validation') return t('checkout.errors.cardNotUsable')
  if (err instanceof ApiError && err.kind === 'forbidden') return t('checkout.errors.forbidden')
  return null
}

async function onScan(value: string): Promise<void> {
  if (busy.value) return
  reset()
  done.value = null
  busy.value = true
  try {
    preview.value = await previewCheckoutScan(value)
    scannedValue.value = value
  } catch (err) {
    problem.value = scanProblem(err)
    if (!problem.value) error.value = err
  } finally {
    busy.value = false
  }
}

/** After a payment, preview again so the blocker clears (same card value). */
async function rescan(): Promise<void> {
  if (!scannedValue.value) return
  const value = scannedValue.value
  try {
    preview.value = await previewCheckoutScan(value)
    payingBill.value = null
  } catch (err) {
    error.value = err
  }
}

async function confirm(): Promise<void> {
  if (!scannedValue.value || !preview.value || busy.value || !identityOk.value) return
  busy.value = true
  error.value = null
  try {
    const result: CheckoutDone = await confirmCheckoutScan(scannedValue.value, reason.value.trim() || undefined)
    done.value = {
      cards: result.released_cards.map((c) => c.code),
      visitNo: result.visit.visit_no,
      name: preview.value.patient.full_name,
    }
    reset()
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') {
      // Something changed since the preview (e.g. a new charge): show the live state.
      problem.value = t('checkout.errors.changed')
      await rescan()
    } else {
      error.value = err
    }
  } finally {
    busy.value = false
  }
}

async function runSearch(): Promise<void> {
  const term = search.value.trim()
  if (!term) return
  searching.value = true
  searchError.value = null
  manualVisit.value = null
  try {
    visits.value = (await listVisits({ status: 'active', q: term, per_page: 20 })).data
  } catch (err) {
    searchError.value = err
  } finally {
    searching.value = false
  }
}

function chooseVisit(visit: VisitDetail): void {
  manualVisit.value = visit
  manualBillId.value = null
  identityOk.value = false
  error.value = null
  problem.value = null
}

async function manualCheckout(): Promise<void> {
  const visit = manualVisit.value
  if (!visit || busy.value || !identityOk.value) return
  busy.value = true
  error.value = null
  problem.value = null
  try {
    const closed = await checkoutVisit(visit.id, reason.value.trim() || undefined)
    done.value = {
      cards: visit.active_tags.map((tag) => tag.code),
      visitNo: closed.visit_no,
      name: visit.patient?.full_name ?? '',
    }
    manualVisit.value = null
    visits.value = []
    search.value = ''
    reason.value = ''
    identityOk.value = false
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') {
      // Most likely an unpaid bill: load it so the balance can be taken here.
      try {
        const bill = await getVisitBill(visit.id)
        if (bill.balance > 0) {
          manualBillId.value = bill.id
          problem.value = t('checkout.errors.unpaid', { amount: formatMoney(bill.balance, bill.currency) })
          return
        }
      } catch {
        // No bill: fall through to the generic message.
      }
      problem.value = t('checkout.errors.refused')
    } else {
      error.value = err
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="checkout">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('checkout.heading') }}</h1>
        <p class="page-intro">{{ t('checkout.intro') }}</p>
      </div>
    </div>

    <!-- Collect the card -->
    <div v-if="done" class="card success" role="status">
      <p class="done-title">{{ t('checkout.done', { name: done.name, visit: done.visitNo }) }}</p>
      <p v-if="done.cards.length" class="collect">{{ t('checkout.collectCard', { cards: done.cards.join(', ') }) }}</p>
      <p v-else>{{ t('checkout.noCard') }}</p>
    </div>

    <p v-if="!canCheckout" class="warning" role="alert">{{ t('checkout.errors.forbidden') }}</p>

    <template v-else>
      <div class="card">
        <QrScanInput id-prefix="checkout-scan" :busy="busy" :label="t('checkout.scanLabel')" @scan="onScan" />
        <button type="button" class="link-button" @click="manual = !manual; reset()">
          {{ manual ? t('checkout.useCard') : t('checkout.noCardSearch') }}
        </button>
      </div>

      <p v-if="problem" class="warning" role="alert">{{ problem }}</p>
      <ApiErrorMessage v-if="error" :error="error" />

      <!-- Preview from a card scan -->
      <div v-if="preview" class="card preview">
        <PatientBanner :patient="preview.patient" />
        <p class="muted">
          {{ preview.visit.visit_no }} · {{ t(`checkout.visitType.${preview.visit.type}`) }}
          <span v-if="preview.visit.opened_at"> · {{ t('checkout.since', { time: formatDateTime(preview.visit.opened_at) ?? '' }) }}</span>
        </p>

        <div v-for="(b, i) in preview.blockers" :key="`b${i}`" class="blocker" role="alert">
          <p><strong>{{ t('checkout.blocked') }}</strong> {{ b.message }}</p>
          <button v-if="b.code === 'unpaid_bill' && b.bill_id && auth.can('billing.view')" type="button" @click="payingBill = b.bill_id">
            {{ t('checkout.takePayment') }}
          </button>
        </div>
        <BillPanel v-if="payingBill" :bill-id="payingBill" @settled="rescan" />

        <ul v-if="preview.warnings.length" class="warnings" role="list">
          <li v-for="(w, i) in preview.warnings" :key="`w${i}`">{{ w.message }}</li>
        </ul>
        <p v-if="!preview.blockers.length && !preview.warnings.length" class="notice">{{ t('checkout.allClear') }}</p>

        <template v-if="preview.can_checkout">
          <div v-if="!identityOk" class="confirm" role="group" aria-labelledby="checkout-confirm">
            <p id="checkout-confirm" class="confirm-title">{{ t('cards.scan.confirmTitle') }}</p>
            <p>{{ t('cards.scan.confirmBody') }}</p>
            <div class="confirm-buttons">
              <button type="button" @click="identityOk = true">{{ t('cards.scan.match') }}</button>
              <button type="button" class="danger" @click="reset">{{ t('cards.scan.noMatch') }}</button>
            </div>
          </div>
          <form v-else class="finish" novalidate @submit.prevent="confirm">
            <div class="field">
              <label for="checkout-reason">{{ t('checkout.reason') }}</label>
              <input id="checkout-reason" v-model="reason" maxlength="500" :placeholder="t('checkout.reasonPlaceholder')" />
            </div>
            <button type="submit" class="go" :disabled="busy">{{ t('checkout.confirm') }}</button>
          </form>
        </template>
        <p v-else-if="!unpaid" class="hint">{{ t('checkout.cannotYet') }}</p>
        <button type="button" class="secondary" @click="reset">{{ t('checkout.cancel') }}</button>
      </div>

      <!-- Manual checkout (no card) -->
      <div v-if="manual" class="card manual">
        <h2>{{ t('checkout.manualHeading') }}</h2>
        <form class="search" @submit.prevent="runSearch">
          <div class="field">
            <label for="checkout-search">{{ t('checkout.search') }}</label>
            <input id="checkout-search" v-model="search" type="search" autocomplete="off" />
          </div>
          <button type="submit" :disabled="searching || !search.trim()">{{ t('checkout.find') }}</button>
        </form>
        <ApiErrorMessage v-if="searchError" :error="searchError" />
        <ul v-if="visits.length && !manualVisit" class="results" role="list">
          <li v-for="v in visits" :key="v.id">
            <button type="button" class="result" @click="chooseVisit(v)">
              {{ v.patient?.full_name }} · {{ v.patient?.patient_no }} · {{ v.visit_no }} ({{ t(`checkout.visitType.${v.type}`) }})
            </button>
          </li>
        </ul>
        <p v-else-if="!searching && search.trim() && !visits.length && !manualVisit && !searchError" class="hint">{{ t('checkout.noneFound') }}</p>

        <template v-if="manualVisit">
          <PatientBanner v-if="manualVisit.patient" :patient="manualVisit.patient" />
          <p class="muted">{{ manualVisit.visit_no }} · {{ t(`checkout.visitType.${manualVisit.type}`) }}</p>
          <BillPanel v-if="manualBillId" :bill-id="manualBillId" @settled="manualBillId = null; problem = null" />
          <div v-if="!identityOk" class="confirm" role="group">
            <p class="confirm-title">{{ t('cards.scan.confirmTitle') }}</p>
            <div class="confirm-buttons">
              <button type="button" @click="identityOk = true">{{ t('cards.scan.match') }}</button>
              <button type="button" class="danger" @click="manualVisit = null">{{ t('cards.scan.noMatch') }}</button>
            </div>
          </div>
          <form v-else class="finish" novalidate @submit.prevent="manualCheckout">
            <div class="field">
              <label for="manual-reason">{{ t('checkout.reason') }}</label>
              <input id="manual-reason" v-model="reason" maxlength="500" />
            </div>
            <button type="submit" class="go" :disabled="busy">{{ t('checkout.confirm') }}</button>
          </form>
        </template>
      </div>
    </template>
  </section>
</template>

<style scoped>
.checkout {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.success {
  border-left: 6px solid var(--color-success);
  background: var(--color-success-surface);
}

.done-title {
  margin: 0;
  font-weight: 800;
}

.collect {
  margin: var(--space-2) 0 0;
  font-size: var(--font-size-lg);
  font-weight: 700;
}

.link-button {
  margin-top: var(--space-2);
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-brand-dark);
  text-decoration: underline;
  box-shadow: none;
}

.blocker {
  margin: var(--space-3) 0;
  padding: var(--space-3);
  border: 2px solid var(--color-alert);
  border-radius: var(--radius);
  background: var(--color-alert-surface);
  color: var(--color-alert);
}

.blocker p {
  margin: 0 0 var(--space-2);
}

.warnings {
  margin: var(--space-3) 0;
  padding: var(--space-3) var(--space-3) var(--space-3) var(--space-5);
  border-radius: var(--radius);
  background: var(--color-warning-surface);
  color: var(--color-warning);
}

.confirm {
  margin: var(--space-3) 0;
  padding: var(--space-3);
  border: 2px solid var(--color-accent);
  border-radius: var(--radius);
}

.confirm-title {
  margin: 0;
  font-weight: 700;
}

.finish,
.search {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2) var(--space-3);
  margin: var(--space-3) 0;
}

.finish .field,
.search .field {
  flex: 1 1 18rem;
  margin: 0;
}

button.go {
  border-color: var(--color-success);
  background: var(--color-success);
}

.results {
  margin: var(--space-2) 0;
  padding: 0;
  list-style: none;
}

.result {
  width: 100%;
  margin-bottom: var(--space-1);
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  text-align: left;
}

.manual h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}
</style>
