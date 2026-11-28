<script setup lang="ts">
/**
 * Pass-card inventory: counts, search, list, create (QR batch or RFID card)
 * and print. Cards are blank until linked to a visit at arrival.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ApiError, type Pagination } from '@/api/client'
import { generateTags, listTags, MAX_BATCH, registerTag, type Tag } from '@/api/tags'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import CardStatusBadge from '@/components/CardStatusBadge.vue'
import PaginationControls from '@/components/PaginationControls.vue'
import QrScanInput from '@/components/QrScanInput.vue'
import { cardStateFromTag } from '@/domain/cards'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import { usePrintQueue } from '@/stores/printQueue'

const PER_PAGE = 50
const STATUSES = ['available', 'assigned', 'lost', 'retired'] as const

const auth = useAuthStore()
const router = useRouter()
const queue = usePrintQueue()

const filters = reactive({ status: '' as '' | (typeof STATUSES)[number], label: '', q: '' })
const page = ref(1)
const tags = ref<Tag[]>([])
const counts = ref<Record<string, number>>({})
const pagination = ref<Pagination | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const selected = ref<string[]>([])

const canManage = computed(() => auth.can('tags.manage'))
const allOnPageSelected = computed(() => tags.value.length > 0 && tags.value.every((tag) => selected.value.includes(tag.id)))

// Generate a QR batch
const batch = reactive({ count: 20 as number | string, label: '' })
const generating = ref(false)
const generateError = ref<unknown>(null)
const generated = ref<{ count: number; from: string; to: string; label: string } | null>(null)
const countError = ref(false)

// Register one RFID card
const rfidLabel = ref('')
const registering = ref(false)
const registerProblem = ref<string | null>(null)
const registered = ref<string | null>(null)

let searchTimer: ReturnType<typeof setTimeout> | undefined

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const result = await listTags({ ...filters, q: filters.q.trim(), page: page.value, per_page: PER_PAGE })
    tags.value = result.data
    counts.value = result.counts
    pagination.value = result.pagination
  } catch (err) {
    error.value = err
    tags.value = []
  } finally {
    loading.value = false
  }
}

function reload(): void {
  page.value = 1
  void load()
}

watch(() => [filters.status, filters.label], reload)
watch(
  () => filters.q,
  () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(reload, 300)
  },
)

function toggleAll(): void {
  const ids = tags.value.map((tag) => tag.id)
  selected.value = allOnPageSelected.value
    ? selected.value.filter((id) => !ids.includes(id))
    : [...new Set([...selected.value, ...ids])]
}

function printSelected(): void {
  const chosen = tags.value.filter((tag) => selected.value.includes(tag.id))
  queue.set(chosen)
  void router.push({ name: 'tag-print' })
}

async function generate(): Promise<void> {
  const count = Number(batch.count)
  countError.value = !Number.isInteger(count) || count < 1 || count > MAX_BATCH
  if (countError.value || generating.value) return
  generating.value = true
  generateError.value = null
  generated.value = null
  try {
    const label = batch.label.trim()
    const created = await generateTags(count, label || undefined)
    generated.value = { count: created.length, from: created[0]?.code ?? '', to: created[created.length - 1]?.code ?? '', label }
    queue.set(created)
    reload()
  } catch (err) {
    generateError.value = err
  } finally {
    generating.value = false
  }
}

function printGenerated(): void {
  if (generated.value?.label) void router.push({ name: 'tag-print', query: { label: generated.value.label } })
  else void router.push({ name: 'tag-print' })
}

async function registerRfid(uid: string): Promise<void> {
  if (registering.value) return
  registering.value = true
  registerProblem.value = null
  registered.value = null
  try {
    const tag = await registerTag({ rfid_uid: uid, ...(rfidLabel.value.trim() ? { label: rfidLabel.value.trim() } : {}) })
    registered.value = tag.code
    reload()
  } catch (err) {
    registerProblem.value =
      err instanceof ApiError && err.kind === 'validation'
        ? (Object.values(err.fieldErrors)[0]?.[0] ?? t('tagsAdmin.rfidRejected'))
        : null
    if (!registerProblem.value) registerProblem.value = t('errors.server')
  } finally {
    registering.value = false
  }
}

function findScanned(value: string): void {
  filters.q = value
  filters.status = ''
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('tagsAdmin.heading') }}</h1>
        <p class="page-intro">{{ t('tagsAdmin.intro') }}</p>
      </div>
    </div>

    <ul class="counts" role="list">
      <li>
        <button type="button" class="count" :class="{ active: filters.status === '' }" @click="filters.status = ''">
          <span class="n">{{ Object.values(counts).reduce((a, b) => a + b, 0) }}</span>
          <span>{{ t('tagsAdmin.all') }}</span>
        </button>
      </li>
      <li v-for="status in STATUSES" :key="status">
        <button type="button" class="count" :class="[status, { active: filters.status === status }]" @click="filters.status = status">
          <span class="n">{{ counts[status] ?? 0 }}</span>
          <span>{{ t(`tagsAdmin.status.${status}`) }}</span>
        </button>
      </li>
    </ul>

    <!-- Create cards (front office) -->
    <section v-if="canManage" class="create" aria-labelledby="create-title">
      <h2 id="create-title">{{ t('tagsAdmin.create') }}</h2>
      <div class="create-grid">
        <form class="create-box" novalidate @submit.prevent="generate">
          <h3>{{ t('tagsAdmin.generateTitle') }}</h3>
          <p class="hint">{{ t('tagsAdmin.generateHint') }}</p>
          <div class="row">
            <div class="field">
              <label for="batch-count">{{ t('tagsAdmin.count') }}</label>
              <input id="batch-count" v-model="batch.count" type="number" min="1" :max="MAX_BATCH" :aria-invalid="countError ? 'true' : 'false'" />
            </div>
            <div class="field grow">
              <label for="batch-label">{{ t('tagsAdmin.batchLabel') }}</label>
              <input id="batch-label" v-model="batch.label" maxlength="100" :placeholder="t('tagsAdmin.batchLabelPlaceholder')" />
            </div>
          </div>
          <p v-if="countError" class="field-error">{{ t('tagsAdmin.countRange', { max: MAX_BATCH }) }}</p>
          <ApiErrorMessage v-if="generateError" :error="generateError" />
          <div v-if="generated" class="notice" role="status">
            <p>{{ t('tagsAdmin.generated', { count: generated.count, from: generated.from, to: generated.to }) }}</p>
            <button type="button" @click="printGenerated">{{ t('tagsAdmin.printBatch') }}</button>
          </div>
          <button type="submit" :disabled="generating">{{ generating ? t('common.saving') : t('tagsAdmin.generate') }}</button>
        </form>

        <div class="create-box">
          <h3>{{ t('tagsAdmin.rfidTitle') }}</h3>
          <p class="hint">{{ t('tagsAdmin.rfidHint') }}</p>
          <div class="field">
            <label for="rfid-label">{{ t('tagsAdmin.batchLabel') }}</label>
            <input id="rfid-label" v-model="rfidLabel" maxlength="100" />
          </div>
          <QrScanInput id-prefix="rfid" :autofocus="false" :busy="registering" :label="t('tagsAdmin.rfidField')" @scan="registerRfid" />
          <p v-if="registerProblem" class="warning" role="alert">{{ registerProblem }}</p>
          <p v-if="registered" class="notice" role="status">{{ t('tagsAdmin.registered', { code: registered }) }}</p>
        </div>
      </div>
    </section>

    <form class="filters" role="search" @submit.prevent>
      <label class="search">
        <span>{{ t('tagsAdmin.search') }}</span>
        <input v-model="filters.q" type="search" maxlength="60" autocomplete="off" />
      </label>
      <label>
        <span>{{ t('tagsAdmin.batchLabel') }}</span>
        <input v-model.lazy="filters.label" maxlength="100" />
      </label>
    </form>
    <details class="scan-find">
      <summary>{{ t('tagsAdmin.scanToFind') }}</summary>
      <QrScanInput id-prefix="find" :autofocus="false" @scan="findScanned" />
    </details>

    <ApiErrorMessage v-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="loading && !tags.length" class="state-message" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="!tags.length" class="state-message" role="status">{{ t('tagsAdmin.empty') }}</p>

    <template v-else>
      <div class="buttons list-actions">
        <button type="button" :disabled="!selected.length" @click="printSelected">
          {{ t('tagsAdmin.printSelected', { count: selected.length }) }}
        </button>
        <RouterLink v-if="filters.label" class="button secondary" :to="{ name: 'tag-print', query: { label: filters.label } }">
          {{ t('tagsAdmin.printBatchNamed', { label: filters.label }) }}
        </RouterLink>
      </div>
      <div class="table-wrap">
        <table :aria-busy="loading">
          <thead>
            <tr>
              <th scope="col">
                <input type="checkbox" :checked="allOnPageSelected" :aria-label="t('tagsAdmin.selectAll')" @change="toggleAll" />
              </th>
              <th scope="col">{{ t('tagsAdmin.columns.code') }}</th>
              <th scope="col">{{ t('tagsAdmin.batchLabel') }}</th>
              <th scope="col">RFID</th>
              <th scope="col">{{ t('tagsAdmin.columns.state') }}</th>
              <th scope="col">{{ t('tagsAdmin.columns.linkedTo') }}</th>
              <th scope="col">{{ t('tagsAdmin.columns.created') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="tag in tags" :key="tag.id">
              <td>
                <input v-model="selected" type="checkbox" :value="tag.id" :aria-label="t('tagsAdmin.select', { code: tag.code })" />
              </td>
              <td class="mono">
                <RouterLink :to="{ name: 'tag-detail', params: { id: tag.id } }">{{ tag.code }}</RouterLink>
              </td>
              <td>{{ tag.label ?? t('common.none') }}</td>
              <td>{{ tag.has_rfid ? t('patients.yes') : t('patients.no') }}</td>
              <td><CardStatusBadge :state="cardStateFromTag(tag.status)" /></td>
              <td>
                <template v-if="tag.paired_to">
                  {{ tag.paired_to.patient.patient_no }}
                  <span v-if="tag.paired_to.visit" class="muted">· {{ tag.paired_to.visit.visit_no }}</span>
                </template>
                <span v-else class="muted">{{ t('common.none') }}</span>
              </td>
              <td>{{ formatDateTime(tag.created_at) ?? t('common.none') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationControls v-if="pagination" :pagination="pagination" :disabled="loading" @change="(p: number) => { page = p; load() }" />
    </template>
  </section>
</template>

<style scoped>
.counts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  list-style: none;
  margin: 0 0 var(--space-4);
  padding: 0;
}

.count {
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  min-width: 7.5rem;
  min-height: 3.5rem;
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-weight: 600;
}

.count .n {
  font-size: 1.375rem;
  font-weight: 800;
  color: var(--color-brand-dark);
}

.count.active {
  border-color: var(--color-brand);
  background: var(--color-brand-tint);
}

.count:hover:not(:disabled) {
  color: var(--color-text-muted);
}

.count.lost .n,
.count.retired .n {
  color: var(--color-alert);
}

.count.assigned .n {
  color: var(--color-success);
}

.create {
  margin-bottom: var(--space-4);
}

.create h2 {
  margin: 0 0 var(--space-2);
  font-size: 1.125rem;
}

.create-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(20rem, 1fr));
  gap: var(--space-3);
}

.create-box {
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.create-box h3 {
  margin: 0 0 var(--space-1);
  font-size: 1rem;
}

.row {
  display: flex;
  gap: var(--space-3);
}

.row .field {
  flex: 0 1 8rem;
}

.row .grow {
  flex: 1 1 12rem;
}

.filters .search {
  flex: 2 1 16rem;
}

.scan-find {
  margin-bottom: var(--space-3);
}

.scan-find summary {
  cursor: pointer;
  font-weight: 650;
  color: var(--color-brand);
}

.list-actions {
  margin-bottom: var(--space-2);
}

.mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.muted {
  color: var(--color-text-muted);
}
</style>
