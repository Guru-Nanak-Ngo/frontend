<script setup lang="ts">
/**
 * Doctor: prescribe and send to the pharmacy (POST /visits/{id}/prescriptions).
 * Search the catalogue (stock shown), or add a drug the hospital doesn't stock
 * by name. "Use the consultation notes" prefills from the notes' medications
 * as a proposal the doctor reviews. The backend works out quantities.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import {
  createPrescription,
  getPrescriptionDraft,
  listDrugs,
  type Drug,
  type Prescription,
} from '@/api/pharmacy'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import {
  FREQUENCIES,
  ROUTES,
  emptyPrescribeRow,
  isBlank,
  rowToItem,
  validatePrescribeRows,
  type PrescribeRow,
  type RowProblem,
} from '@/domain/pharmacy'
import { t } from '@/i18n'

const MAX_ITEMS = 30

const props = defineProps<{ visitId: string; consultationId?: string; diagnosisNote?: string }>()
const emit = defineEmits<{ done: [prescription: Prescription]; cancel: [] }>()

const rows = ref<PrescribeRow[]>([])
const stock = ref<Record<string, Drug>>({})
const notes = ref(props.diagnosisNote ?? '')
const search = ref('')
const results = ref<Drug[]>([])
const searching = ref(false)
const searchError = ref<unknown>(null)
const prefillNotice = ref<string | null>(null)
const prefillError = ref<unknown>(null)
const problems = ref<Record<number, RowProblem[]>>({})
const serverErrors = ref<Record<number, string[]>>({})
const submitError = ref<unknown>(null)
const saving = ref(false)

const filledRows = computed(() => rows.value.filter((r) => !isBlank(r)))
let searchTimer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | null = null

watch(search, (term) => {
  clearTimeout(searchTimer)
  if (term.trim().length < 2) {
    results.value = []
    return
  }
  searchTimer = setTimeout(() => void runSearch(term.trim()), 250)
})

async function runSearch(term: string): Promise<void> {
  controller?.abort()
  const current = new AbortController()
  controller = current
  searching.value = true
  searchError.value = null
  try {
    results.value = (await listDrugs({ q: term, per_page: 15 }, current.signal)).data
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    searchError.value = err
  } finally {
    if (controller === current) searching.value = false
  }
}

function addDrug(drug: Drug): void {
  if (rows.value.length >= MAX_ITEMS) return
  stock.value[drug.code] = drug
  rows.value.push({ ...emptyPrescribeRow(), drug: drug.code, drug_name: drug.display_name })
  search.value = ''
  results.value = []
}

function addFreeText(): void {
  if (rows.value.length >= MAX_ITEMS) return
  rows.value.push({ ...emptyPrescribeRow(), drug_name: search.value.trim() })
  search.value = ''
  results.value = []
}

function removeRow(index: number): void {
  rows.value.splice(index, 1)
  problems.value = {}
  serverErrors.value = {}
}

async function prefill(): Promise<void> {
  if (!props.consultationId) return
  prefillError.value = null
  prefillNotice.value = null
  try {
    const draft = await getPrescriptionDraft(props.consultationId)
    if (!draft.items.length) {
      prefillNotice.value = t('doctor.prescribe.noMedications')
      return
    }
    for (const item of draft.items) {
      if (rows.value.length >= MAX_ITEMS) break
      if (item.drug) stock.value[item.drug.code] = item.drug
      rows.value.push({
        ...emptyPrescribeRow(),
        drug: item.drug?.code ?? '',
        drug_name: item.drug?.display_name ?? item.drug_name ?? '',
        dose: item.dose ?? '',
        route: item.route ?? 'oral',
        frequency: item.frequency ?? '',
        duration_days: item.duration_days ? String(item.duration_days) : '',
        quantity: item.quantity ? String(item.quantity) : '',
      })
    }
    prefillNotice.value = t('doctor.prescribe.prefilled', { n: draft.items.length })
  } catch (err) {
    prefillError.value = err
  }
}

function problemText(problem: RowProblem): string {
  return t(`doctor.prescribe.errors.${problem}`)
}

/** `items.2.quantity` → row 2 (indexes refer to the filled rows that were sent). */
function mapServerErrors(err: ApiError, sent: number[]): void {
  const byRow: Record<number, string[]> = {}
  for (const [key, messages] of Object.entries(err.fieldErrors)) {
    const match = /^items\.(\d+)\./.exec(key)
    if (!match) continue
    const row = sent[Number(match[1])]
    if (row === undefined) continue
    ;(byRow[row] ??= []).push(...messages)
  }
  serverErrors.value = byRow
}

async function submit(): Promise<void> {
  if (saving.value) return
  serverErrors.value = {}
  submitError.value = null
  problems.value = validatePrescribeRows(rows.value)
  if (!filledRows.value.length || Object.keys(problems.value).length) return
  const sent = rows.value.map((row, i) => (isBlank(row) ? -1 : i)).filter((i) => i >= 0)
  saving.value = true
  try {
    const prescription = await createPrescription(props.visitId, {
      items: sent.map((i) => rowToItem(rows.value[i]!)),
      notes: notes.value.trim() || undefined,
      consultation_id: props.consultationId,
    })
    emit('done', prescription)
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation' && Object.keys(err.fieldErrors).some((k) => k.startsWith('items.'))) {
      mapServerErrors(err, sent)
    } else {
      submitError.value = err
    }
  } finally {
    saving.value = false
  }
}

onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  controller?.abort()
})
</script>

<template>
  <form class="prescribe card" novalidate @submit.prevent="submit">
    <h3>{{ t('doctor.prescribe.heading') }}</h3>

    <div class="toolbar">
      <div class="field grow">
        <label for="rx-search">{{ t('doctor.prescribe.search') }}</label>
        <input id="rx-search" v-model="search" type="search" autocomplete="off" :placeholder="t('doctor.prescribe.searchPlaceholder')" />
      </div>
      <button v-if="props.consultationId" type="button" class="secondary" @click="prefill">{{ t('doctor.prescribe.useNotes') }}</button>
    </div>
    <p v-if="prefillNotice" class="hint" role="status">{{ prefillNotice }}</p>
    <ApiErrorMessage v-if="prefillError" :error="prefillError" />

    <div v-if="search.trim().length >= 2" class="results">
      <p v-if="searching" class="hint" role="status">{{ t('common.loading') }}</p>
      <ApiErrorMessage v-else-if="searchError" :error="searchError" />
      <ul v-else role="list">
        <li v-for="drug in results" :key="drug.code">
          <button type="button" class="result" @click="addDrug(drug)">
            <span class="drug-name">{{ drug.display_name }}</span>
            <StatusBadge
              :label="drug.in_stock ? t('doctor.prescribe.inStock', { n: drug.stock_quantity }) : t('doctor.prescribe.outOfStock')"
              :tone="!drug.in_stock ? 'alert' : drug.low_stock ? 'warning' : 'success'"
            />
          </button>
        </li>
        <li>
          <button type="button" class="result secondary" @click="addFreeText">
            {{ t('doctor.prescribe.notStocked', { name: search.trim() }) }}
          </button>
        </li>
      </ul>
    </div>

    <p v-if="!rows.length" class="hint">{{ t('doctor.prescribe.empty') }}</p>

    <div v-for="(row, i) in rows" :key="i" class="item" :class="{ invalid: problems[i] || serverErrors[i] }">
      <div class="item-head">
        <strong>{{ i + 1 }}. {{ row.drug_name || t('doctor.prescribe.unnamed') }}</strong>
        <StatusBadge v-if="!row.drug" :label="t('doctor.prescribe.freeText')" tone="warning" />
        <StatusBadge
          v-else-if="stock[row.drug] && !stock[row.drug]!.in_stock"
          :label="t('doctor.prescribe.outOfStock')"
          tone="alert"
        />
        <button type="button" class="secondary small" :aria-label="t('doctor.prescribe.remove')" @click="removeRow(i)">✕</button>
      </div>
      <div class="grid">
        <div v-if="!row.drug" class="field wide">
          <label :for="`rx-name-${i}`">{{ t('doctor.prescribe.drugName') }}</label>
          <input :id="`rx-name-${i}`" v-model="row.drug_name" maxlength="200" />
        </div>
        <div class="field">
          <label :for="`rx-dose-${i}`">{{ t('doctor.prescribe.dose') }}</label>
          <input :id="`rx-dose-${i}`" v-model="row.dose" maxlength="50" placeholder="500mg" />
        </div>
        <div class="field">
          <label :for="`rx-units-${i}`">{{ t('doctor.prescribe.doseUnits') }}</label>
          <input :id="`rx-units-${i}`" v-model="row.dose_units" inputmode="numeric" />
        </div>
        <div class="field">
          <label :for="`rx-route-${i}`">{{ t('doctor.prescribe.route') }}</label>
          <select :id="`rx-route-${i}`" v-model="row.route">
            <option v-for="r in ROUTES" :key="r" :value="r">{{ t(`doctor.prescribe.routes.${r}`) }}</option>
          </select>
        </div>
        <div class="field">
          <label :for="`rx-freq-${i}`">{{ t('doctor.prescribe.frequency') }}</label>
          <select :id="`rx-freq-${i}`" v-model="row.frequency" :aria-invalid="problems[i]?.includes('frequency')">
            <option value="" disabled>{{ t('doctor.prescribe.choose') }}</option>
            <option v-for="f in FREQUENCIES" :key="f" :value="f">{{ t(`doctor.prescribe.frequencies.${f}`) }}</option>
            <option v-if="row.frequency && !(FREQUENCIES as readonly string[]).includes(row.frequency)" :value="row.frequency">
              {{ row.frequency }}
            </option>
          </select>
        </div>
        <div class="field">
          <label :for="`rx-days-${i}`">{{ t('doctor.prescribe.days') }}</label>
          <input :id="`rx-days-${i}`" v-model="row.duration_days" inputmode="numeric" />
        </div>
        <div class="field">
          <label :for="`rx-qty-${i}`">{{ t('doctor.prescribe.quantity') }}</label>
          <input :id="`rx-qty-${i}`" v-model="row.quantity" inputmode="numeric" :aria-describedby="`rx-qty-hint-${i}`" />
          <p :id="`rx-qty-hint-${i}`" class="hint">{{ t('doctor.prescribe.quantityHint') }}</p>
        </div>
        <div class="field wide">
          <label :for="`rx-instr-${i}`">{{ t('doctor.prescribe.instructions') }}</label>
          <input :id="`rx-instr-${i}`" v-model="row.instructions" maxlength="500" />
        </div>
      </div>
      <p v-for="p in problems[i] ?? []" :key="p" class="field-error">{{ problemText(p) }}</p>
      <p v-for="(m, j) in serverErrors[i] ?? []" :key="`s${j}`" class="field-error">{{ m }}</p>
    </div>

    <div class="field">
      <label for="rx-notes">{{ t('doctor.prescribe.notes') }}</label>
      <input id="rx-notes" v-model="notes" maxlength="500" />
    </div>

    <ApiErrorMessage v-if="submitError" :error="submitError" />

    <div class="buttons">
      <button type="submit" :disabled="saving || !filledRows.length">
        {{ saving ? t('common.saving') : t('doctor.prescribe.send') }}
      </button>
      <button type="button" class="secondary" :disabled="saving" @click="emit('cancel')">{{ t('common.cancel') }}</button>
    </div>
  </form>
</template>

<style scoped>
.prescribe h3 {
  margin-top: 0;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2);
}

.toolbar .field.grow {
  flex: 1 1 18rem;
  margin: 0;
}

.results ul {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: var(--space-2) 0;
  padding: 0;
  list-style: none;
}

.result {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  gap: var(--space-2);
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  text-align: left;
}

.result:hover:not(:disabled) {
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}

.item {
  margin: var(--space-3) 0;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.item.invalid {
  border-color: var(--color-alert);
}

.item-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.item-head button {
  margin-left: auto;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  gap: 0 var(--space-2);
  margin-top: var(--space-2);
}

.grid .wide {
  grid-column: 1 / -1;
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}
</style>
