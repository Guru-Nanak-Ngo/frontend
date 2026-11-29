<script setup lang="ts">
/**
 * Stock for one drug: restock, return or adjust (POST /drugs/{code}/stock;
 * adjustments need a note), and the stock ledger. Stock can never go negative;
 * the backend says so with 422.
 */
import { onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { adjustStock, listMovements, type Drug, type StockMovement, type StockReason } from '@/api/pharmacy'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import { formToStockBody, validateStockForm, type StockForm, type StockFormErrors } from '@/domain/pharmacy'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'

const REASONS: readonly StockReason[] = ['restock', 'return', 'adjustment']

const props = defineProps<{ drug: Drug; canUpdate: boolean }>()
const emit = defineEmits<{ updated: [drug: Drug] }>()

const form = ref<StockForm>({ reason: 'restock', change: '', note: '', reference: '' })
const errors = ref<StockFormErrors>({})
const serverError = ref<string | null>(null)
const submitError = ref<unknown>(null)
const saving = ref(false)
const notice = ref<string | null>(null)
const movements = ref<StockMovement[]>([])
const loading = ref(true)
const loadError = ref<unknown>(null)

async function loadMovements(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    movements.value = await listMovements(props.drug.code)
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  if (saving.value) return
  notice.value = null
  serverError.value = null
  submitError.value = null
  errors.value = validateStockForm(form.value)
  if (Object.keys(errors.value).length) return
  saving.value = true
  try {
    const drug = await adjustStock(props.drug.code, formToStockBody(form.value))
    notice.value = t('pharmacy.stock.saved', { n: drug.stock_quantity, unit: drug.unit })
    form.value = { reason: form.value.reason, change: '', note: '', reference: '' }
    emit('updated', drug)
    void loadMovements()
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') {
      serverError.value = Object.values(err.fieldErrors)[0]?.[0] ?? t('pharmacy.stock.refused')
    } else {
      submitError.value = err
    }
  } finally {
    saving.value = false
  }
}

onMounted(loadMovements)
</script>

<template>
  <section class="stock card" aria-labelledby="stock-title">
    <h2 id="stock-title">{{ t('pharmacy.stock.title', { name: props.drug.display_name }) }}</h2>
    <p class="on-hand">
      {{ t('pharmacy.stock.onHand', { n: props.drug.stock_quantity, unit: props.drug.unit }) }}
      <span class="muted"> · {{ t('pharmacy.stock.reorderAt', { n: props.drug.reorder_level }) }}</span>
    </p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>

    <form v-if="props.canUpdate" class="adjust" novalidate @submit.prevent="save">
      <div class="field">
        <label for="stock-reason">{{ t('pharmacy.stock.reason') }}</label>
        <select id="stock-reason" v-model="form.reason">
          <option v-for="r in REASONS" :key="r" :value="r">{{ t(`pharmacy.stock.reasons.${r}`) }}</option>
        </select>
      </div>
      <div class="field">
        <label for="stock-change">{{ t('pharmacy.stock.change') }}</label>
        <input id="stock-change" v-model="form.change" inputmode="numeric" :aria-invalid="Boolean(errors.change)" aria-describedby="stock-change-hint" />
        <p id="stock-change-hint" class="hint">{{ form.reason === 'adjustment' ? t('pharmacy.stock.adjustHint') : t('pharmacy.stock.addHint') }}</p>
        <p v-if="errors.change" class="field-error">{{ t(`pharmacy.stock.errors.${errors.change}`) }}</p>
      </div>
      <div class="field">
        <label for="stock-ref">{{ t('pharmacy.stock.reference') }}</label>
        <input id="stock-ref" v-model="form.reference" maxlength="50" />
      </div>
      <div class="field grow">
        <label for="stock-note">{{ form.reason === 'adjustment' ? t('pharmacy.stock.noteRequired') : t('pharmacy.stock.note') }}</label>
        <input id="stock-note" v-model="form.note" maxlength="500" :aria-invalid="Boolean(errors.note)" />
        <p v-if="errors.note" class="field-error">{{ t('pharmacy.stock.errors.noteRequired') }}</p>
      </div>
      <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('pharmacy.stock.save') }}</button>
    </form>
    <p v-if="serverError" class="field-error" role="alert">{{ serverError }}</p>
    <ApiErrorMessage v-if="submitError" :error="submitError" />

    <h3>{{ t('pharmacy.stock.ledger') }}</h3>
    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="loadMovements">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!movements.length" class="hint">{{ t('pharmacy.stock.noMovements') }}</p>
    <table v-else class="ledger">
      <thead>
        <tr>
          <th scope="col">{{ t('pharmacy.stock.when') }}</th>
          <th scope="col">{{ t('pharmacy.stock.reason') }}</th>
          <th scope="col" class="num">{{ t('pharmacy.stock.change') }}</th>
          <th scope="col" class="num">{{ t('pharmacy.stock.balance') }}</th>
          <th scope="col">{{ t('pharmacy.stock.details') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(m, i) in movements" :key="i">
          <td>{{ formatDateTime(m.at) }}</td>
          <td>{{ t(`pharmacy.stock.reasons.${m.reason}`) }}</td>
          <td class="num" :class="{ minus: m.change < 0 }">{{ m.change > 0 ? `+${m.change}` : m.change }}</td>
          <td class="num">{{ m.balance_after }}</td>
          <td>{{ [m.reference, m.note, m.by].filter(Boolean).join(' · ') }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.stock h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.stock h3 {
  margin: var(--space-4) 0 var(--space-2);
  font-size: var(--font-size-base);
}

.on-hand {
  font-weight: 700;
}

.adjust {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0 var(--space-3);
}

.adjust .field {
  flex: 0 1 11rem;
}

.adjust .field.grow {
  flex: 1 1 16rem;
}

.adjust button {
  margin-bottom: var(--space-3);
}

.ledger {
  width: 100%;
  border-collapse: collapse;
}

.ledger th,
.ledger td {
  padding: var(--space-1) var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  font-size: var(--font-size-sm);
}

.ledger .num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.minus {
  color: var(--color-alert);
}
</style>
