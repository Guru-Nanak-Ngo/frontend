<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { getRoleMatrix, listRoles, type Role, type RoleMatrix } from '@/api/roles'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { actionLabel, moduleLabel, roleLabel } from './labels'
import { groupPermissions } from './roleRules'

const roles = ref<Role[]>([])
const matrix = ref<RoleMatrix | null>(null)
const loading = ref(true)
const error = ref<unknown>(null)

const groups = computed(() => (matrix.value ? groupPermissions(matrix.value.modules) : []))
const grantedByRole = computed(
  () => new Map((matrix.value?.roles ?? []).map((role) => [role.name, new Set(role.permissions)])),
)

function has(roleName: string, permission: string): boolean {
  return grantedByRole.value.get(roleName)?.has(permission) ?? false
}

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const [roleList, roleMatrix] = await Promise.all([listRoles(), getRoleMatrix()])
    roles.value = roleList
    matrix.value = roleMatrix
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <section>
    <h1>{{ t('rolesAdmin.heading') }}</h1>
    <p class="muted">{{ t('rolesAdmin.intro') }}</p>

    <p v-if="loading" role="status">{{ t('common.loading') }}</p>

    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ t('rolesAdmin.columns.role') }}</th>
              <th scope="col">{{ t('rolesAdmin.columns.description') }}</th>
              <th scope="col">{{ t('rolesAdmin.columns.users') }}</th>
              <th scope="col">{{ t('rolesAdmin.columns.permissions') }}</th>
              <th scope="col">{{ t('rolesAdmin.columns.type') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="role in roles" :key="role.name">
              <td>
                <RouterLink :to="{ name: 'admin-role', params: { name: role.name } }">
                  {{ roleLabel(role.name, role.label) }}
                </RouterLink>
              </td>
              <td>{{ role.description ?? t('common.none') }}</td>
              <td>{{ role.users_count ?? t('common.none') }}</td>
              <td>{{ role.permissions.length }}</td>
              <td>
                <StatusBadge
                  :label="role.is_system ? t('rolesAdmin.system') : t('rolesAdmin.custom')"
                  :tone="role.is_system ? 'neutral' : 'warning'"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <section v-if="matrix" aria-labelledby="matrix-heading">
        <h2 id="matrix-heading">{{ t('rolesAdmin.matrixHeading') }}</h2>
        <p class="muted">{{ t('rolesAdmin.matrixIntro') }}</p>
        <div class="table-wrap">
          <table class="matrix">
            <thead>
              <tr>
                <th scope="col">{{ t('rolesAdmin.columns.permission') }}</th>
                <th v-for="role in matrix.roles" :key="role.name" scope="col" class="role-col">
                  {{ roleLabel(role.name, role.label) }}
                </th>
              </tr>
            </thead>
            <tbody v-for="group in groups" :key="group.module">
              <tr class="module-row">
                <th :colspan="matrix.roles.length + 1" scope="colgroup">{{ moduleLabel(group.module) }}</th>
              </tr>
              <tr v-for="permission in group.permissions" :key="permission.name">
                <th scope="row" class="permission">{{ actionLabel(permission.action) }}</th>
                <td v-for="role in matrix.roles" :key="role.name" class="cell">
                  <span v-if="has(role.name, permission.name)" aria-hidden="true">✓</span>
                  <span class="visually-hidden">
                    {{ has(role.name, permission.name) ? t('rolesAdmin.granted') : t('rolesAdmin.notGranted') }}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.muted {
  color: var(--color-text-muted);
}

.table-wrap {
  overflow-x: auto;
  margin-bottom: var(--space-4);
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

.matrix .role-col {
  font-size: 0.875rem;
  min-width: 6rem;
}

.matrix .module-row th {
  background: var(--color-surface-muted);
}

.matrix .permission {
  font-weight: normal;
  padding-left: var(--space-4);
}

.matrix .cell {
  text-align: center;
  color: var(--color-success);
  font-weight: 700;
}
</style>
