<script setup lang="ts">
/**
 * Drug catalogue and stock (GET /drugs): search, low-stock reorder list,
 * inactive drugs, price and stock per drug. Add and edit need `pharmacy.create`
 * / `pharmacy.update`; stock moves and the ledger open per drug.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { Pagination } from '@/api/client'
import { listDrugs, type Drug } from '@/api/pharmacy'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PaginationControls from '@/components/PaginationControls.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { formatMoney } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import DrugEditor from './DrugEditor.vue'
import DrugStockPanel from './DrugStockPanel.vue'

const auth = useAuthStore()

const q = ref('')
const lowStock = ref(false)
const includeInactive = ref(false)
const page = ref(1)
const drugs = ref<Drug[]>([])
const pagination = ref<Pagination | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const notice = ref<string | null>(null)
/** null = closed, 'new' = adding, a Drug = editing. */
const editing = ref<Drug | 'new' | null>(null)
const stockFor = ref<Drug | null>(null)

const canCreate = computed(() => auth.can('pharmacy.create'))
const canUpdate = computed(() => auth.can('pharmacy.update'))

let searchTimer: ReturnType<typeof setTimeout> | undefined

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const result = await listDrugs({
      q: q.value.trim() || undefined,
      low_stock: lowStock.value,
      include_inactive: includeInactive.value,
      page: page.value,
      per_page: 50,
    })
    drugs.value = result.data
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

watch([lowStock, includeInactive], reload)
watch(q, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(reload, 300)
})

function replace(drug: Drug): void {
  const index = drugs.value.findIndex((d) => d.code === drug.code)
  if (index >= 0) drugs.value[index] = drug
  else drugs.value.unshift(drug)
  if (stockFor.value?.code === drug.code) stockFor.value = drug
}

function onSaved(drug: Drug): void {
  notice.value = editing.value === 'new' ? t('pharmacy.catalogue.added', { name: drug.display_name }) : t('pharmacy.catalogue.updated')
  editing.value = null
  replace(drug)
}

function openStock(drug: Drug): void {
  editing.value = null
  stockFor.value = stockFor.value?.code === drug.code ? null : drug
}

function stockTone(drug: Drug): 'alert' | 'warning' | 'success' {
  if (!drug.in_stock) return 'alert'
  return drug.low_stock ? 'warning' : 'success'
}

onMounted(load)
onBeforeUnmount(() => clearTimeout(searchTimer))
</script>

<template>
  <section class="catalogue">
    <RouterLink class="back-link" :to="{ name: 'pharmacy-queue' }">{{ t('pharmacy.counter.back') }}</RouterLink>
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('pharmacy.catalogue.heading') }}</h1>
        <p class="page-intro">{{ t('pharmacy.catalogue.intro') }}</p>
      </div>
      <button v-if="canCreate && editing !== 'new'" type="button" @click="editing = 'new'; stockFor = null; notice = null">
        {{ t('pharmacy.catalogue.add') }}
      </button>
    </div>

    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <DrugEditor v-if="editing === 'new'" @saved="onSaved" @cancel="editing = null" />

    <div class="filters">
      <div class="field grow">
        <label for="drug-q">{{ t('pharmacy.catalogue.search') }}</label>
        <input id="drug-q" v-model="q" type="search" autocomplete="off" />
      </div>
      <label class="checkbox">
        <input v-model="lowStock" type="checkbox" />
        <span>{{ t('pharmacy.catalogue.lowOnly') }}</span>
      </label>
      <label class="checkbox">
        <input v-model="includeInactive" type="checkbox" />
        <span>{{ t('pharmacy.catalogue.inactive') }}</span>
      </label>
    </div>

    <p v-if="loading && !drugs.length" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!drugs.length" class="state-message" role="status">
      {{ lowStock ? t('pharmacy.catalogue.noneLow') : t('pharmacy.catalogue.empty') }}
    </p>

    <template v-else>
      <table class="drugs">
        <thead>
          <tr>
            <th scope="col">{{ t('pharmacy.catalogue.fields.name') }}</th>
            <th scope="col">{{ t('pharmacy.catalogue.fields.code') }}</th>
            <th scope="col" class="num">{{ t('pharmacy.catalogue.fields.unit_price') }}</th>
            <th scope="col" class="num">{{ t('pharmacy.catalogue.stock') }}</th>
            <th scope="col"><span class="visually-hidden">{{ t('pharmacy.catalogue.actions') }}</span></th>
          </tr>
        </thead>
        <tbody>
          <template v-for="drug in drugs" :key="drug.code">
            <tr :class="{ inactive: !drug.is_active }">
              <td>
                <strong>{{ drug.display_name }}</strong>
                <span v-if="drug.generic_name" class="muted"> · {{ drug.generic_name }}</span>
                <StatusBadge v-if="!drug.is_active" :label="t('pharmacy.catalogue.inactiveBadge')" />
              </td>
              <td><code>{{ drug.code }}</code></td>
              <td class="num">{{ formatMoney(drug.unit_price, 'KES') }} / {{ drug.unit }}</td>
              <td class="num">
                <StatusBadge
                  :label="drug.in_stock ? t('pharmacy.catalogue.inStock', { n: drug.stock_quantity }) : t('doctor.prescribe.outOfStock')"
                  :tone="stockTone(drug)"
                />
              </td>
              <td class="row-actions">
                <button type="button" class="secondary small" @click="openStock(drug)">{{ t('pharmacy.catalogue.stockButton') }}</button>
                <button v-if="canUpdate" type="button" class="secondary small" @click="editing = drug; stockFor = null; notice = null">
                  {{ t('pharmacy.catalogue.edit') }}
                </button>
              </td>
            </tr>
            <tr v-if="(editing !== 'new' && editing?.code === drug.code) || stockFor?.code === drug.code" class="detail">
              <td colspan="5">
                <DrugEditor v-if="editing !== 'new' && editing?.code === drug.code" :drug="drug" @saved="onSaved" @cancel="editing = null" />
                <DrugStockPanel v-else-if="stockFor" :drug="stockFor" :can-update="canUpdate" @updated="replace" />
              </td>
            </tr>
          </template>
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
  align-items: flex-end;
  gap: var(--space-2) var(--space-4);
}

.filters .field.grow {
  flex: 1 1 18rem;
}

.drugs {
  width: 100%;
  border-collapse: collapse;
}

.drugs th,
.drugs td {
  padding: var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: middle;
}

.drugs .num {
  text-align: right;
  white-space: nowrap;
}

.drugs tr.inactive td {
  color: var(--color-text-muted);
}

.drugs tr.detail td {
  background: var(--color-surface-muted);
}

.row-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-1);
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}
</style>
