<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { listRoles, type Role } from '@/api/roles'
import { deleteUser, getUser, setUserRoles, setUserStatus, type User } from '@/api/users'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import { assignableRoles, manageBlock, sameRoles } from './userRules'

const props = defineProps<{ id: string }>()

const auth = useAuthStore()
const router = useRouter()

const user = ref<User | null>(null)
const loading = ref(true)
const loadError = ref<unknown>(null)

const allRoles = ref<Role[]>([])
const selectedRoles = ref<string[]>([])

type Panel = 'status' | 'delete' | null
const openPanel = ref<Panel>(null)
const reason = ref('')
const saving = ref(false)
const actionError = ref<unknown>(null)
const notice = ref<string | null>(null)

const actor = computed(() => ({ id: auth.user?.id ?? '', roles: auth.roles }))
const block = computed(() => (user.value ? manageBlock(actor.value, user.value) : null))
const canManage = computed(() => user.value !== null && block.value === null)

const canEdit = computed(() => auth.can('users.update') && block.value !== 'super_admin_protected')
const canChangeStatus = computed(() => canManage.value && auth.can('users.suspend'))
const canChangeRoles = computed(() => canManage.value && auth.can('users.assign_roles') && allRoles.value.length > 0)
const canDelete = computed(() => canManage.value && auth.can('users.delete'))

const roleOptions = computed(() => assignableRoles(actor.value, allRoles.value))
const rolesChanged = computed(() => !sameRoles(selectedRoles.value, user.value?.roles ?? []))

function setUser(next: User): void {
  user.value = next
  selectedRoles.value = [...(next.roles ?? [])]
}

function roleLabel(name: string): string {
  const key = `roles.${name}`
  const translated = t(key)
  return translated === key ? (allRoles.value.find((r) => r.name === name)?.label ?? name) : translated
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    setUser(await getUser(props.id))
  } catch (err) {
    loadError.value = err
    user.value = null
  } finally {
    loading.value = false
  }
  if (auth.can('roles.view') && auth.can('users.assign_roles') && !allRoles.value.length) {
    try {
      allRoles.value = await listRoles()
    } catch {
      // Without the role list the roles editor stays hidden; the server still enforces everything.
    }
  }
}

watch(() => props.id, load, { immediate: true })

function togglePanel(panel: Panel): void {
  openPanel.value = openPanel.value === panel ? null : panel
  reason.value = ''
  actionError.value = null
}

/** Runs one action with a shared saving flag, error and success notice. */
async function run(action: () => Promise<void>, successKey: string): Promise<void> {
  if (saving.value) return
  saving.value = true
  actionError.value = null
  notice.value = null
  try {
    await action()
    notice.value = t(successKey)
    openPanel.value = null
  } catch (err) {
    actionError.value = err
    // 403/404 mean our copy is stale (e.g. permissions changed): reload it.
    if (err instanceof ApiError && (err.kind === 'not_found' || err.kind === 'forbidden')) void load()
  } finally {
    saving.value = false
  }
}

function confirmStatus(): Promise<void> {
  const target = user.value
  if (!target) return Promise.resolve()
  const next = target.status === 'active' ? 'suspended' : 'active'
  return run(async () => {
    setUser(await setUserStatus(target.id, next, reason.value.trim() || undefined))
  }, 'users.actions.statusSaved')
}

function saveRoles(): Promise<void> {
  const target = user.value
  if (!target) return Promise.resolve()
  return run(async () => {
    setUser(await setUserRoles(target.id, selectedRoles.value))
  }, 'users.actions.rolesSaved')
}

async function confirmDelete(): Promise<void> {
  const target = user.value
  if (!target) return
  await run(() => deleteUser(target.id), 'users.actions.deleted')
  if (!actionError.value) await router.replace({ name: 'admin-users' })
}
</script>

<template>
  <section>
    <RouterLink :to="{ name: 'admin-users' }">{{ t('users.backToList') }}</RouterLink>

    <p v-if="loading && !user" role="status">{{ t('common.loading') }}</p>

    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <template v-else-if="user">
      <div class="heading-row">
        <h1>{{ user.name }}</h1>
        <StatusBadge
          :label="t(`users.status.${user.status}`)"
          :tone="user.status === 'active' ? 'success' : 'alert'"
        />
        <RouterLink v-if="canEdit" class="button" :to="{ name: 'admin-user-edit', params: { id: user.id } }">
          {{ t('users.actions.edit') }}
        </RouterLink>
      </div>

      <p v-if="notice" class="notice" role="status">{{ notice }}</p>
      <ApiErrorMessage v-if="actionError" :error="actionError" />

      <dl class="details">
        <dt>{{ t('users.fields.email') }}</dt>
        <dd>{{ user.email }}</dd>
        <dt>{{ t('users.fields.phone') }}</dt>
        <dd>{{ user.phone ?? t('common.none') }}</dd>
        <dt>{{ t('users.fields.employeeNo') }}</dt>
        <dd>{{ user.employee_no ?? t('common.none') }}</dd>
        <dt>{{ t('users.fields.roles') }}</dt>
        <dd>{{ (user.roles ?? []).map(roleLabel).join(', ') || t('common.none') }}</dd>
        <dt>{{ t('users.fields.lastLogin') }}</dt>
        <dd>{{ formatDateTime(user.last_login_at) ?? t('users.never') }}</dd>
        <dt>{{ t('users.fields.created') }}</dt>
        <dd>{{ formatDateTime(user.created_at) ?? t('common.none') }}</dd>
      </dl>

      <p v-if="auth.can('audit_logs.view')" class="history-links">
        <RouterLink :to="{ name: 'admin-audit-logs', query: { subject_type: 'user', subject_id: user.id } }">
          {{ t('users.actions.historyOfAccount') }}
        </RouterLink>
        <RouterLink :to="{ name: 'admin-audit-logs', query: { user_id: user.id } }">
          {{ t('users.actions.actionsByAccount') }}
        </RouterLink>
      </p>

      <p v-if="block === 'self'" class="info">{{ t('users.blocked.self') }}</p>
      <p v-else-if="block === 'super_admin_protected'" class="info">{{ t('users.blocked.superAdmin') }}</p>

      <section v-if="canChangeRoles" class="panel" aria-labelledby="roles-heading">
        <h2 id="roles-heading">{{ t('users.actions.rolesHeading') }}</h2>
        <fieldset :disabled="saving">
          <legend class="visually-hidden">{{ t('users.fields.roles') }}</legend>
          <label v-for="role in roleOptions" :key="role.name" class="checkbox">
            <input v-model="selectedRoles" type="checkbox" :value="role.name" />
            {{ roleLabel(role.name) }}
          </label>
        </fieldset>
        <p class="hint">{{ t('users.actions.rolesHint') }}</p>
        <button type="button" :disabled="saving || !rolesChanged" @click="saveRoles">
          {{ saving ? t('common.saving') : t('users.actions.saveRoles') }}
        </button>
      </section>

      <section v-if="canChangeStatus" class="panel" aria-labelledby="status-heading">
        <h2 id="status-heading">{{ t('users.actions.statusHeading') }}</h2>
        <button type="button" :aria-expanded="openPanel === 'status'" @click="togglePanel('status')">
          {{ user.status === 'active' ? t('users.actions.suspend') : t('users.actions.reactivate') }}
        </button>
        <form v-if="openPanel === 'status'" class="confirm" @submit.prevent="confirmStatus">
          <p v-if="user.status === 'active'">{{ t('users.actions.suspendWarning') }}</p>
          <label>
            <span>{{ t('users.actions.reason') }}</span>
            <textarea v-model="reason" maxlength="500" rows="2" />
          </label>
          <div class="confirm-buttons">
            <button type="submit" class="danger" :disabled="saving">
              {{
                saving
                  ? t('common.saving')
                  : user.status === 'active'
                    ? t('users.actions.confirmSuspend')
                    : t('users.actions.confirmReactivate')
              }}
            </button>
            <button type="button" :disabled="saving" @click="togglePanel(null)">{{ t('common.cancel') }}</button>
          </div>
        </form>
      </section>

      <section v-if="canDelete" class="panel" aria-labelledby="delete-heading">
        <h2 id="delete-heading">{{ t('users.actions.deleteHeading') }}</h2>
        <button type="button" :aria-expanded="openPanel === 'delete'" @click="togglePanel('delete')">
          {{ t('users.actions.delete') }}
        </button>
        <div v-if="openPanel === 'delete'" class="confirm">
          <p>{{ t('users.actions.deleteWarning') }}</p>
          <div class="confirm-buttons">
            <button type="button" class="danger" :disabled="saving" @click="confirmDelete">
              {{ saving ? t('common.saving') : t('users.actions.confirmDelete') }}
            </button>
            <button type="button" :disabled="saving" @click="togglePanel(null)">{{ t('common.cancel') }}</button>
          </div>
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

.details {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--space-1) var(--space-3);
}

.details dt {
  font-weight: 600;
}

.details dd {
  margin: 0;
}

.panel {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.panel h2 {
  margin-top: 0;
  font-size: 1.125rem;
}

fieldset {
  border: 0;
  padding: 0;
  margin: 0 0 var(--space-2);
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
}

.checkbox {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.confirm {
  margin-top: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-width: 32rem;
}

.confirm label {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.confirm-buttons {
  display: flex;
  gap: var(--space-2);
}

.history-links {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
}

.hint,
.info {
  color: var(--color-text-muted);
}

.notice {
  padding: var(--space-2) var(--space-3);
  border-left: 4px solid var(--color-success);
  background: var(--color-success-surface);
  color: var(--color-success);
}
</style>
