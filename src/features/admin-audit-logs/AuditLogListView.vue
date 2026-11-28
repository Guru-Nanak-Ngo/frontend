<script setup lang="ts">
/**
 * Read-only audit trail. Filters stay in page state. The only URL query keys
 * are opaque ULIDs (`user_id`, `subject_type` + `subject_id`), used by links
 * from an account's page.
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  AUDIT_EVENTS,
  AUDIT_SUBJECT_TYPES,
  AUDIT_TAGS,
  listAuditLogs,
  type AuditLogEntry,
  type AuditSubjectType,
} from '@/api/auditLogs'
import type { Pagination } from '@/api/client'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PaginationControls from '@/components/PaginationControls.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import { changeRows, dateRangeError, displayValue, eventLabelKey, eventTone } from './auditRules'

const PER_PAGE = 25

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const filters = reactive({ event: '', tag: '', from: '', to: '', request_id: '' })
const page = ref(1)

function queryString(key: string): string {
  const value = route.query[key]
  return typeof value === 'string' ? value : ''
}

const actorFilter = computed(() => queryString('user_id'))
const subjectFilter = computed(() => {
  const type = queryString('subject_type')
  const id = queryString('subject_id')
  return id && (AUDIT_SUBJECT_TYPES as readonly string[]).includes(type)
    ? { type: type as AuditSubjectType, id }
    : null
})

const entries = ref<AuditLogEntry[]>([])
const pagination = ref<Pagination | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const expanded = ref<string | null>(null)

const rangeError = computed(() => dateRangeError(filters.from, filters.to))

let controller: AbortController | null = null
let requestIdTimer: ReturnType<typeof setTimeout> | undefined

async function load(): Promise<void> {
  if (rangeError.value) return
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = null
  try {
    const result = await listAuditLogs(
      {
        event: filters.event ? [filters.event] : [],
        tag: filters.tag,
        from: filters.from,
        to: filters.to,
        request_id: filters.request_id.trim(),
        user_id: actorFilter.value,
        subject_type: subjectFilter.value?.type,
        subject_id: subjectFilter.value?.id,
        page: page.value,
        per_page: PER_PAGE,
      },
      current.signal,
    )
    entries.value = result.data
    pagination.value = result.meta.pagination ?? null
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err
    entries.value = []
    pagination.value = null
  } finally {
    if (controller === current) loading.value = false
  }
}

function reloadFromFirstPage(): void {
  page.value = 1
  expanded.value = null
  void load()
}

watch(
  () => [filters.event, filters.tag, filters.from, filters.to, actorFilter.value, subjectFilter.value?.id],
  reloadFromFirstPage,
  { immediate: true },
)
watch(
  () => filters.request_id,
  () => {
    clearTimeout(requestIdTimer)
    requestIdTimer = setTimeout(reloadFromFirstPage, 300)
  },
)

function changePage(next: number): void {
  page.value = next
  expanded.value = null
  void load()
}

function clearLinkFilters(): void {
  void router.replace({ name: 'admin-audit-logs' })
}

function toggle(id: string): void {
  expanded.value = expanded.value === id ? null : id
}

function fieldLabel(field: string): string {
  const key = `audit.fields.${field}`
  const translated = t(key)
  return translated === key ? field : translated
}

function roleLabel(name: string): string {
  const key = `roles.${name}`
  const translated = t(key)
  return translated === key ? name : translated
}

const canOpenUsers = computed(() => auth.can('users.view'))
const canOpenPatients = computed(() => auth.can('patients.view'))

function subjectLabel(type: string): string {
  const key = `audit.subjects.${type}`
  const translated = t(key)
  return translated === key ? type : translated
}

onBeforeUnmount(() => {
  controller?.abort()
  clearTimeout(requestIdTimer)
})
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('audit.heading') }}</h1>
        <p class="page-intro">{{ t('audit.intro') }}</p>
      </div>
    </div>

    <div v-if="actorFilter || subjectFilter" class="link-filter" role="status">
      <span>{{ actorFilter ? t('audit.filteredByActor') : t('audit.filteredBySubject') }}</span>
      <button type="button" @click="clearLinkFilters">{{ t('audit.clearFilter') }}</button>
    </div>

    <form class="filters" role="search" @submit.prevent>
      <label>
        <span>{{ t('audit.eventFilter') }}</span>
        <select v-model="filters.event">
          <option value="">{{ t('audit.anyEvent') }}</option>
          <option v-for="event in AUDIT_EVENTS" :key="event" :value="event">{{ t(`audit.events.${event}`) }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('audit.tagFilter') }}</span>
        <select v-model="filters.tag">
          <option value="">{{ t('audit.anyTag') }}</option>
          <option v-for="tag in AUDIT_TAGS" :key="tag" :value="tag">{{ t(`audit.tags.${tag}`) }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('audit.from') }}</span>
        <input v-model="filters.from" type="date" />
      </label>
      <label>
        <span>{{ t('audit.to') }}</span>
        <input
          v-model="filters.to"
          type="date"
          :aria-invalid="rangeError ? 'true' : 'false'"
          :aria-describedby="rangeError ? 'audit-range-error' : undefined"
        />
      </label>
      <label class="request-id">
        <span>{{ t('audit.requestIdFilter') }}</span>
        <input v-model="filters.request_id" type="search" maxlength="64" autocomplete="off" />
      </label>
    </form>
    <p v-if="rangeError" id="audit-range-error" class="field-error" role="alert">{{ t(rangeError) }}</p>

    <ApiErrorMessage v-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <p v-else-if="loading && !entries.length" class="state-message" role="status">{{ t('common.loading') }}</p>

    <p v-else-if="!entries.length" class="state-message" role="status">{{ t('audit.empty') }}</p>

    <template v-else>
      <p class="total" role="status">{{ t('audit.total', { total: pagination?.total ?? entries.length }) }}</p>
      <div class="table-wrap">
        <table :aria-busy="loading">
          <thead>
            <tr>
              <th scope="col">{{ t('audit.columns.time') }}</th>
              <th scope="col">{{ t('audit.columns.event') }}</th>
              <th scope="col">{{ t('audit.columns.actor') }}</th>
              <th scope="col">{{ t('audit.columns.subject') }}</th>
              <th scope="col"><span class="visually-hidden">{{ t('audit.columns.details') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <template v-for="entry in entries" :key="entry.id">
              <tr>
                <td>{{ formatDateTime(entry.created_at) ?? t('common.none') }}</td>
                <td>
                  <StatusBadge :label="t(eventLabelKey(entry.event, AUDIT_EVENTS))" :tone="eventTone(entry.event)" />
                </td>
                <td>
                  <template v-if="entry.actor">
                    <RouterLink
                      v-if="canOpenUsers && entry.actor.id"
                      :to="{ name: 'admin-user', params: { id: entry.actor.id } }"
                    >
                      {{ entry.actor.name ?? t('audit.unknownActor') }}
                    </RouterLink>
                    <span v-else>{{ entry.actor.name ?? t('audit.unknownActor') }}</span>
                    <span v-if="entry.actor.roles.length" class="muted">
                      ({{ entry.actor.roles.map(roleLabel).join(', ') }})
                    </span>
                  </template>
                  <span v-else class="muted">{{ t('audit.system') }}</span>
                </td>
                <td>
                  <template v-if="entry.subject">
                    <RouterLink
                      v-if="entry.subject.type === 'user' && canOpenUsers"
                      :to="{ name: 'admin-user', params: { id: entry.subject.id } }"
                    >
                      {{ t('audit.subjects.user') }}
                    </RouterLink>
                    <RouterLink
                      v-else-if="entry.subject.type === 'patient' && canOpenPatients"
                      :to="{ name: 'patient', params: { id: entry.subject.id } }"
                    >
                      {{ t('audit.subjects.patient') }}
                    </RouterLink>
                    <span v-else-if="entry.subject.type === 'role'">
                      {{ t('audit.subjects.role') }}: {{ roleLabel(entry.subject.id) }}
                    </span>
                    <span v-else>{{ subjectLabel(entry.subject.type) }}</span>
                  </template>
                  <span v-else class="muted">{{ t('common.none') }}</span>
                </td>
                <td>
                  <button
                    type="button"
                    class="secondary"
                    :aria-expanded="expanded === entry.id"
                    :aria-controls="`audit-${entry.id}`"
                    @click="toggle(entry.id)"
                  >
                    {{ expanded === entry.id ? t('audit.hideDetails') : t('audit.showDetails') }}
                  </button>
                </td>
              </tr>
              <tr v-if="expanded === entry.id" :id="`audit-${entry.id}`" class="details-row">
                <td colspan="5">
                  <table v-if="changeRows(entry).length" class="changes">
                    <thead>
                      <tr>
                        <th scope="col">{{ t('audit.columns.field') }}</th>
                        <th scope="col">{{ t('audit.columns.before') }}</th>
                        <th scope="col">{{ t('audit.columns.after') }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="row in changeRows(entry)" :key="row.field">
                        <th scope="row">{{ fieldLabel(row.field) }}</th>
                        <td>{{ displayValue(row.before) ?? t('common.none') }}</td>
                        <td>{{ displayValue(row.after) ?? t('common.none') }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <p v-else class="muted">{{ t('audit.noChanges') }}</p>
                  <dl class="meta">
                    <dt>{{ t('audit.columns.tags') }}</dt>
                    <dd>{{ entry.tags.map((tag) => t(`audit.tags.${tag}`)).join(', ') || t('common.none') }}</dd>
                    <dt>{{ t('audit.columns.ip') }}</dt>
                    <dd>{{ entry.ip_address ?? t('common.none') }}</dd>
                    <dt>{{ t('audit.columns.request') }}</dt>
                    <dd>{{ entry.method ?? '' }} {{ entry.request_id ?? t('common.none') }}</dd>
                    <dt>{{ t('audit.columns.device') }}</dt>
                    <dd class="wrap">{{ entry.user_agent ?? t('common.none') }}</dd>
                  </dl>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
      <PaginationControls v-if="pagination" :pagination="pagination" :disabled="loading" @change="changePage" />
    </template>
  </section>
</template>

<style scoped>
.link-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  border-color: var(--color-brand-tint);
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
  font-size: var(--font-size-sm);
}

.filters .request-id {
  flex: 2 1 14rem;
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

.table-wrap table {
  min-width: 44rem;
}

.details-row > td {
  background: var(--color-surface-muted);
}

.changes {
  margin-bottom: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.meta {
  display: grid;
  grid-template-columns: minmax(7rem, max-content) minmax(0, 1fr);
  gap: var(--space-2) var(--space-3);
  margin: 0;
  font-size: var(--font-size-sm);
}

.meta dt {
  color: var(--color-text-muted);
  font-weight: 650;
}

.meta dd {
  margin: 0;
}

.wrap {
  overflow-wrap: anywhere;
}
</style>
