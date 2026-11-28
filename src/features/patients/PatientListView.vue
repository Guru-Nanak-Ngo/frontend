<script setup lang="ts">
/**
 * Patient register: search and open a record. Keyboard-first (search is focused
 * on load). Search terms stay in page state, never in this page's URL.
 */
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { Pagination } from '@/api/client'
import {
  GENDERS,
  listPatients,
  PATIENT_SORTS,
  PATIENT_SOURCES,
  type Gender,
  type Patient,
  type PatientSort,
  type PatientSource,
} from '@/api/patients'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PaginationControls from '@/components/PaginationControls.vue'
import { formatKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDate, formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const PER_PAGE = 25
const SEARCH_DELAY_MS = 300

const auth = useAuthStore()

const filters = reactive({
  q: '',
  gender: '' as Gender | '',
  source: '' as PatientSource | '',
  sort: 'created_at' as PatientSort,
  direction: 'desc' as 'asc' | 'desc',
})
const page = ref(1)

const patients = ref<Patient[]>([])
const pagination = ref<Pagination | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const searchInput = ref<HTMLInputElement | null>(null)

let controller: AbortController | null = null
let searchTimer: ReturnType<typeof setTimeout> | undefined

async function load(): Promise<void> {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = null
  try {
    const result = await listPatients(
      { ...filters, q: filters.q.trim(), page: page.value, per_page: PER_PAGE },
      current.signal,
    )
    patients.value = result.data
    pagination.value = result.meta.pagination ?? null
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err
    patients.value = []
    pagination.value = null
  } finally {
    if (controller === current) loading.value = false
  }
}

function reloadFromFirstPage(): void {
  page.value = 1
  void load()
}

watch(
  () => filters.q,
  () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(reloadFromFirstPage, SEARCH_DELAY_MS)
  },
)
watch(() => [filters.gender, filters.source, filters.sort, filters.direction], reloadFromFirstPage)

function changePage(next: number): void {
  page.value = next
  void load()
}

onMounted(() => {
  searchInput.value?.focus()
  void load()
})

onBeforeUnmount(() => {
  controller?.abort()
  clearTimeout(searchTimer)
})
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('patients.listHeading') }}</h1>
        <p class="page-intro">{{ t('patients.listIntro') }}</p>
      </div>
      <RouterLink v-if="auth.can('patients.create')" class="button" :to="{ name: 'patient-new' }">
        {{ t('patients.register') }}
      </RouterLink>
    </div>

    <form class="filters" role="search" @submit.prevent>
      <label class="search">
        <span>{{ t('patients.searchLabel') }}</span>
        <input
          ref="searchInput"
          v-model="filters.q"
          type="search"
          maxlength="100"
          autocomplete="off"
          aria-describedby="patient-search-hint"
        />
        <span id="patient-search-hint" class="hint">{{ t('patients.searchHint') }}</span>
      </label>
      <label>
        <span>{{ t('patients.fields.gender') }}</span>
        <select v-model="filters.gender">
          <option value="">{{ t('patients.anyGender') }}</option>
          <option v-for="gender in GENDERS" :key="gender" :value="gender">{{ t(`patients.gender.${gender}`) }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('patients.fields.source') }}</span>
        <select v-model="filters.source">
          <option value="">{{ t('patients.anySource') }}</option>
          <option v-for="source in PATIENT_SOURCES" :key="source" :value="source">
            {{ t(`patients.source.${source}`) }}
          </option>
        </select>
      </label>
      <label>
        <span>{{ t('patients.sortLabel') }}</span>
        <select v-model="filters.sort">
          <option v-for="sort in PATIENT_SORTS" :key="sort" :value="sort">{{ t(`patients.sort.${sort}`) }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('users.directionLabel') }}</span>
        <select v-model="filters.direction">
          <option value="asc">{{ t('users.direction.asc') }}</option>
          <option value="desc">{{ t('users.direction.desc') }}</option>
        </select>
      </label>
    </form>

    <ApiErrorMessage v-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <p v-else-if="loading && !patients.length" class="state-message" role="status">{{ t('common.loading') }}</p>

    <div v-else-if="!patients.length" class="state-message" role="status">
      <p>{{ filters.q.trim() ? t('patients.noMatch') : t('patients.empty') }}</p>
      <RouterLink v-if="auth.can('patients.create')" :to="{ name: 'patient-new' }">{{ t('patients.register') }}</RouterLink>
    </div>

    <template v-else>
      <p class="total" role="status">{{ t('patients.total', { total: pagination?.total ?? patients.length }) }}</p>
      <div class="table-wrap">
        <table :aria-busy="loading">
          <thead>
            <tr>
              <th scope="col">{{ t('patients.fields.patientNo') }}</th>
              <th scope="col">{{ t('patients.fields.name') }}</th>
              <th scope="col">{{ t('patients.columns.sexAge') }}</th>
              <th scope="col">{{ t('patients.fields.dateOfBirth') }}</th>
              <th scope="col">{{ t('patients.fields.phone') }}</th>
              <th scope="col">{{ t('patients.fields.source') }}</th>
              <th scope="col">{{ t('patients.columns.registered') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="patient in patients" :key="patient.id">
              <td class="mono">{{ patient.patient_no }}</td>
              <td>
                <RouterLink :to="{ name: 'patient', params: { id: patient.id } }">{{ patient.full_name }}</RouterLink>
              </td>
              <td>
                {{ patient.gender ? t(`patients.gender.${patient.gender}`) : t('common.none') }}
                <template v-if="patient.age !== null">· {{ patient.age }}</template>
              </td>
              <td>{{ formatDate(patient.date_of_birth) ?? t('common.none') }}</td>
              <td class="mono">{{ formatKenyanPhone(patient.phone) }}</td>
              <td>{{ t(`patients.source.${patient.source}`) }}</td>
              <td>{{ formatDateTime(patient.created_at) ?? t('common.none') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationControls v-if="pagination" :pagination="pagination" :disabled="loading" @change="changePage" />
    </template>
  </section>
</template>

<style scoped>
.filters .search {
  flex: 2 1 20rem;
}

.table-wrap table {
  min-width: 56rem;
}

.mono {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.total {
  display: inline-block;
  margin: 0 0 var(--space-3);
  padding: var(--space-1) var(--space-3);
  border-radius: 999px;
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
  font-size: var(--font-size-sm);
  font-weight: 650;
}
</style>
