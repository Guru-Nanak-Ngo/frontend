<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { ApiError } from '@/api/client'
import { getRole, getRoleMatrix, updateRolePermissions, type Role } from '@/api/roles'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { actionLabel, moduleLabel, permissionLabel, roleLabel } from './labels'
import {
  blockingPermissions,
  canGrant,
  diffPermissions,
  groupPermissions,
  roleEditBlock,
  type PermissionGroup,
} from './roleRules'

const props = defineProps<{ name: string }>()

const auth = useAuthStore()

const role = ref<Role | null>(null)
const groups = ref<PermissionGroup[]>([])
const selected = ref<string[]>([])
const loading = ref(true)
const loadError = ref<unknown>(null)

const confirming = ref(false)
const saving = ref(false)
const saveError = ref<unknown>(null)
const notice = ref<string | null>(null)

const actor = computed(() => ({ roles: auth.roles, permissions: auth.permissions }))
const block = computed(() => (role.value ? roleEditBlock(actor.value, role.value.name) : null))
const editable = computed(() => role.value !== null && block.value === null)

const diff = computed(() => diffPermissions(role.value?.permissions ?? [], selected.value))
const changed = computed(() => diff.value.added.length > 0 || diff.value.removed.length > 0)
const blocking = computed(() => (editable.value ? blockingPermissions(actor.value, selected.value) : []))

/** Permissions the role has that aren't in the known modules (e.g. added by hand on the server). */
const otherPermissions = computed(() => {
  const known = new Set(groups.value.flatMap((g) => g.permissions.map((p) => p.name)))
  return (role.value?.permissions ?? []).filter((p) => !known.has(p))
})

useUnsavedChangesGuard(() => changed.value && !saving.value)

function setRole(next: Role): void {
  role.value = next
  selected.value = [...next.permissions]
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  confirming.value = false
  notice.value = null
  saveError.value = null
  try {
    const [roleData, matrix] = await Promise.all([getRole(props.name), getRoleMatrix()])
    setRole(roleData)
    groups.value = groupPermissions(matrix.modules)
  } catch (err) {
    loadError.value = err
    role.value = null
  } finally {
    loading.value = false
  }
}

watch(() => props.name, load, { immediate: true })

/** A permission the actor doesn't hold can be removed, but not added back. */
function isDisabled(permission: string): boolean {
  if (!editable.value || saving.value || confirming.value) return true
  return !canGrant(actor.value, permission) && !selected.value.includes(permission)
}

function reset(): void {
  if (role.value) selected.value = [...role.value.permissions]
  confirming.value = false
  saveError.value = null
}

async function save(): Promise<void> {
  const current = role.value
  if (!current || saving.value || blocking.value.length) return
  saving.value = true
  saveError.value = null
  notice.value = null
  try {
    setRole(await updateRolePermissions(current.name, selected.value))
    notice.value = t('rolesAdmin.saved')
    confirming.value = false
  } catch (err) {
    saveError.value = err
    if (err instanceof ApiError && err.kind === 'not_found') void load()
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section>
    <RouterLink :to="{ name: 'admin-roles' }">{{ t('rolesAdmin.backToList') }}</RouterLink>

    <p v-if="loading" role="status">{{ t('common.loading') }}</p>

    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="role">
      <div class="heading-row">
        <h1>{{ roleLabel(role.name, role.label) }}</h1>
        <StatusBadge
          :label="role.is_system ? t('rolesAdmin.system') : t('rolesAdmin.custom')"
          :tone="role.is_system ? 'neutral' : 'warning'"
        />
      </div>
      <p v-if="role.description" class="muted">{{ role.description }}</p>
      <p class="muted">{{ t('rolesAdmin.usersWithRole', { count: role.users_count ?? '?' }) }}</p>

      <p v-if="block === 'no_permission'" class="info">{{ t('rolesAdmin.blocked.noPermission') }}</p>
      <p v-else-if="block === 'super_admin_role'" class="info">{{ t('rolesAdmin.blocked.superAdminRole') }}</p>

      <div v-if="editable && role.is_system" class="warning" role="note">
        {{ t('rolesAdmin.systemWarning') }}
      </div>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <ApiErrorMessage v-if="saveError" :error="saveError" />

      <form @submit.prevent="confirming = true">
        <fieldset v-for="group in groups" :key="group.module" class="group">
          <legend>{{ moduleLabel(group.module) }}</legend>
          <label v-for="permission in group.permissions" :key="permission.name" class="checkbox">
            <input
              v-model="selected"
              type="checkbox"
              :value="permission.name"
              :disabled="isDisabled(permission.name)"
            />
            {{ actionLabel(permission.action) }}
          </label>
        </fieldset>

        <p v-if="otherPermissions.length" class="muted">
          {{ t('rolesAdmin.otherPermissions') }} {{ otherPermissions.join(', ') }}
        </p>

        <div v-if="blocking.length" class="warning" role="alert">
          <p>{{ t('rolesAdmin.blockingIntro') }}</p>
          <ul>
            <li v-for="permission in blocking" :key="permission">{{ permissionLabel(permission) }}</li>
          </ul>
        </div>

        <div v-if="editable && !confirming" class="buttons">
          <button type="submit" :disabled="!changed || blocking.length > 0">{{ t('rolesAdmin.review') }}</button>
          <button v-if="changed" type="button" class="secondary" @click="reset">{{ t('rolesAdmin.discard') }}</button>
        </div>
      </form>

      <section v-if="editable && confirming" class="confirm" aria-labelledby="confirm-heading">
        <h2 id="confirm-heading">{{ t('rolesAdmin.confirmHeading') }}</h2>
        <div v-if="diff.added.length">
          <h3>{{ t('rolesAdmin.adding') }}</h3>
          <ul>
            <li v-for="permission in diff.added" :key="permission">{{ permissionLabel(permission) }}</li>
          </ul>
        </div>
        <div v-if="diff.removed.length">
          <h3>{{ t('rolesAdmin.removing') }}</h3>
          <ul>
            <li v-for="permission in diff.removed" :key="permission">{{ permissionLabel(permission) }}</li>
          </ul>
        </div>
        <p>{{ t('rolesAdmin.confirmEffect', { count: role.users_count ?? '?' }) }}</p>
        <div class="buttons">
          <button type="button" class="danger" :disabled="saving" @click="save">
            {{ saving ? t('common.saving') : t('rolesAdmin.confirm') }}
          </button>
          <button type="button" :disabled="saving" @click="confirming = false">{{ t('common.cancel') }}</button>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.heading-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.muted,
.info {
  color: var(--color-text-muted);
}

.group {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
}

.group legend {
  font-weight: 600;
}

.checkbox {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.checkbox:has(input:disabled) {
  color: var(--color-text-muted);
}

.warning {
  margin: var(--space-3) 0;
  padding: var(--space-2) var(--space-3);
  border-left: 4px solid var(--color-warning);
  background: var(--color-warning-surface);
  color: var(--color-warning);
}

.warning p,
.warning ul {
  margin: 0;
}

.notice {
  padding: var(--space-2) var(--space-3);
  border-left: 4px solid var(--color-success);
  background: var(--color-success-surface);
  color: var(--color-success);
}

.buttons {
  display: flex;
  gap: var(--space-2);
}

button.secondary {
  background: transparent;
  color: var(--color-brand);
}

.confirm {
  margin-top: var(--space-4);
  padding: var(--space-3);
  border: 2px solid var(--color-warning);
  border-radius: var(--radius);
}

.confirm h2 {
  margin-top: 0;
  font-size: 1.125rem;
}

.confirm h3 {
  margin: var(--space-2) 0 0;
  font-size: 1rem;
}
</style>
