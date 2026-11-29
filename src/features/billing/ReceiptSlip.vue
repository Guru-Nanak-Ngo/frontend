<script setup lang="ts">
/**
 * Printable receipt slip for a bill (narrow, for a receipt printer or A4).
 * Only successful payments and waivers are listed. Printing hides the rest of
 * the page. Patient name and number only: no clinical details on the slip.
 */
import { computed } from 'vue'
import type { Bill } from '@/api/billing'
import { t } from '@/i18n'
import { formatDateTime, formatMoney } from '@/i18n/format'

const props = defineProps<{ bill: Bill; hospitalName?: string }>()

const printedAt = new Date().toISOString()
const received = computed(() => (props.bill.payments ?? []).filter((p) => p.status === 'success'))
const money = (amount: number) => formatMoney(amount, props.bill.currency)

function print(): void {
  window.print()
}
</script>

<template>
  <div class="receipt-area">
    <button type="button" class="secondary no-print" @click="print">{{ t('billing.receipt.print') }}</button>
    <article class="receipt" :aria-label="t('billing.receipt.title')">
      <header>
        <p class="hospital">{{ props.hospitalName || t('app.title') }}</p>
        <p class="title">{{ props.bill.status === 'settled' ? t('billing.receipt.title') : t('billing.receipt.statement') }}</p>
      </header>
      <dl class="meta">
        <div><dt>{{ t('billing.receipt.bill') }}</dt><dd>{{ props.bill.bill_no }}</dd></div>
        <div v-if="props.bill.patient"><dt>{{ t('billing.receipt.patient') }}</dt><dd>{{ props.bill.patient.full_name }} · {{ props.bill.patient.patient_no }}</dd></div>
        <div v-if="props.bill.visit"><dt>{{ t('billing.receipt.visit') }}</dt><dd>{{ props.bill.visit.visit_no }}</dd></div>
        <div><dt>{{ t('billing.receipt.printed') }}</dt><dd>{{ formatDateTime(printedAt) }}</dd></div>
      </dl>
      <table>
        <tbody>
          <tr v-for="item in props.bill.items ?? []" :key="item.id">
            <td>{{ item.description }} × {{ item.quantity }}</td>
            <td class="num">{{ money(item.amount) }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr><th scope="row">{{ t('billing.panel.total') }}</th><td class="num">{{ money(props.bill.total) }}</td></tr>
          <tr v-if="props.bill.paid"><th scope="row">{{ t('billing.panel.paid') }}</th><td class="num">{{ money(props.bill.paid) }}</td></tr>
          <tr v-if="props.bill.waived"><th scope="row">{{ t('billing.panel.waivedAmount') }}</th><td class="num">{{ money(props.bill.waived) }}</td></tr>
          <tr class="balance"><th scope="row">{{ t('billing.panel.balance') }}</th><td class="num">{{ money(props.bill.balance) }}</td></tr>
        </tfoot>
      </table>
      <ul v-if="received.length" class="paid-by" role="list">
        <li v-for="p in received" :key="p.id">
          {{ t(`billing.method.${p.method}`) }} {{ money(p.amount) }}
          <span v-if="p.mpesa_receipt"> · {{ p.mpesa_receipt }}</span>
          <span v-if="p.reference"> · {{ p.reference }}</span>
          · {{ formatDateTime(p.paid_at ?? p.created_at) }}
        </li>
      </ul>
      <p class="thanks">{{ t('billing.receipt.thanks') }}</p>
    </article>
  </div>
</template>

<style scoped>
.receipt-area {
  margin-top: var(--space-3);
}

.receipt {
  max-width: 22rem;
  margin-top: var(--space-2);
  padding: var(--space-3);
  border: 1px dashed var(--color-border-strong);
  background: #fff;
  color: #000;
  font-size: var(--font-size-sm);
}

.receipt header {
  text-align: center;
}

.receipt p {
  margin: 0;
}

.hospital {
  font-weight: 800;
  font-size: var(--font-size-base);
}

.title {
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.meta {
  margin: var(--space-2) 0;
}

.meta div {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
}

.meta dd {
  margin: 0;
  text-align: right;
}

table {
  width: 100%;
  border-collapse: collapse;
  border-top: 1px dashed #000;
}

td,
th {
  padding: 2px 0;
  text-align: left;
  font-weight: 400;
}

.num {
  text-align: right;
  white-space: nowrap;
}

tfoot tr:first-child th,
tfoot tr:first-child td {
  border-top: 1px dashed #000;
}

.balance th,
.balance td {
  font-weight: 800;
}

.paid-by {
  margin: var(--space-2) 0;
  padding: 0;
  list-style: none;
}

.thanks {
  margin-top: var(--space-2) !important;
  text-align: center;
}

@media print {
  :global(body *) {
    visibility: hidden;
  }

  .receipt,
  .receipt * {
    visibility: visible;
  }

  .receipt {
    position: absolute;
    top: 0;
    left: 0;
    border: 0;
    max-width: 80mm;
  }
}
</style>
