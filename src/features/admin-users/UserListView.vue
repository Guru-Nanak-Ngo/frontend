<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { Pagination } from '@/api/client'
import { listRoles, type Role } from '@/api/roles'
import { listUsers, USER_SORTS, type User, type UserListParams, type UserSort } from '@/api/users'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PaginationControls from '@/components/PaginationControls.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const PER_PAGE = 25
const SEARCH_DELAY_MS = 300

const auth = useAuthStore()

// Filters stay in component state, not the URL.
const filters = reactive({
  search: '',
  role: '',
  status: '' as UserListParams['status'],
  sort: 'name' as UserSort,
  direction: 'asc' as 'asc' | 'desc',
})
const page = ref(1)

const users = ref<User[]>([])
const pagination = ref<Pagination | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)
const roles = ref<Role[]>([])

let controller: AbortController | null = null
let searchTimer: ReturnType<typeof setTimeout> | undefined

async function load(): Promise<void> {
  controller?.abort()
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = null
  try {
    const result = await listUsers({ ...filters, page: page.value, per_page: PER_PAGE }, current.signal)
    users.value = result.data
    pagination.value = result.meta.pagination ?? null
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err
    users.value = []
    pagination.value = null
  } finally {
    if (controller === current) loading.value = false
  }
}

function reloadFromFirstPage(): void {
  page.value = 1
  void load()
}

watch(() => filters.search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(reloadFromFirstPage, SEARCH_DELAY_MS)
})
watch(() => [filters.role, filters.status, filters.sort, filters.direction], reloadFromFirstPage)

function changePage(next: number): void {
  page.value = next
  void load()
}

function roleLabel(name: string): string {
  const key = `roles.${name}`
  const translated = t(key)
  return translated === key ? (roles.value.find((r) => r.name === name)?.label ?? name) : translated
}

onMounted(async () => {
  void load()
  if (auth.can('roles.view')) {
    try {
      roles.value = await listRoles()
    } catch {
      // The role filter just stays hidden.
    }
  }
})

onBeforeUnmount(() => {
  controller?.abort()
  clearTimeout(searchTimer)
})
</script>

<template>
  <section>
    <div class="heading-row">
      <h1>{{ t('users.listHeading') }}</h1>
      <RouterLink v-if="auth.can('users.create')" class="button" :to="{ name: 'admin-user-new' }">
        {{ t('users.newUser') }}
      </RouterLink>
    </div>

    <form class="filters" role="search" @submit.prevent>
      <label class="search">
        <span>{{ t('users.searchLabel') }}</span>
        <input v-model="filters.search" type="search" maxlength="100" autocomplete="off" />
      </label>
      <label v-if="roles.length">
        <span>{{ t('users.roleFilter') }}</span>
        <select v-model="filters.role">
          <option value="">{{ t('users.anyRole') }}</option>
          <option v-for="role in roles" :key="role.name" :value="role.name">{{ roleLabel(role.name) }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('users.statusFilter') }}</span>
        <select v-model="filters.status">
          <option value="">{{ t('users.anyStatus') }}</option>
          <option value="active">{{ t('users.status.active') }}</option>
          <option value="suspended">{{ t('users.status.suspended') }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('users.sortLabel') }}</span>
        <select v-model="filters.sort">
          <option v-for="sort in USER_SORTS" :key="sort" :value="sort">{{ t(`users.sort.${sort}`) }}</option>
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

    <p v-else-if="loading && !users.length" role="status">{{ t('common.loading') }}</p>

    <p v-else-if="!users.length" role="status">{{ t('users.empty') }}</p>

    <template v-else>
      <p class="total" role="status">
        {{ t('users.total', { total: pagination?.total ?? users.length }) }}
      </p>
      <div class="table-wrap">
        <table :aria-busy="loading">
          <thead>
            <tr>
              <th scope="col">{{ t('users.fields.name') }}</th>
              <th scope="col">{{ t('users.fields.email') }}</th>
              <th scope="col">{{ t('users.fields.employeeNo') }}</th>
              <th scope="col">{{ t('users.fields.roles') }}</th>
              <th scope="col">{{ t('users.fields.status') }}</th>
              <th scope="col">{{ t('users.fields.lastLogin') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="user in users" :key="user.id">
              <td>
                <RouterLink :to="{ name: 'admin-user', params: { id: user.id } }">{{ user.name }}</RouterLink>
              </td>
              <td>{{ user.email }}</td>
              <td>{{ user.employee_no ?? t('common.none') }}</td>
              <td>{{ (user.roles ?? []).map(roleLabel).join(', ') || t('common.none') }}</td>
              <td>
                <StatusBadge
                  :label="t(`users.status.${user.status}`)"
                  :tone="user.status === 'active' ? 'success' : 'alert'"
                />
              </td>
              <td>{{ formatDateTime(user.last_login_at) ?? t('users.never') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <PaginationControls v-if="pagination" :pagination="pagination" :disabled="loading" @change="changePage" />
    </template>
  </section>
</template>

<style scoped>
.heading-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}

.filters label {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.filters .search {
  flex: 1 1 18rem;
}

.table-wrap {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: top;
}

table[aria-busy='true'] {
  opacity: 0.6;
}

.total {
  color: var(--color-text-muted);
}
</style>
