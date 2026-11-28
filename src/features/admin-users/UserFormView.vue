<script setup lang="ts">
/** Create (no id) or edit (with id) a staff account. */
import { computed, reactive, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { listRoles, type Role } from '@/api/roles'
import { createUser, getUser, updateUser, type User } from '@/api/users'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import {
  assignableRoles,
  buildCreateBody,
  buildUpdateBody,
  emptyUserForm,
  formFromUser,
  isUserFormDirty,
  serverFieldErrors,
  validateUserForm,
  type UserForm,
  type UserFormField,
} from './userRules'

const props = defineProps<{ id?: string }>()

const auth = useAuthStore()
const router = useRouter()

const mode = computed(() => (props.id ? 'edit' : 'create'))

const original = ref<User | null>(null)
const initial = ref<UserForm>(emptyUserForm())
const form = reactive<UserForm>(emptyUserForm())

/** Client errors hold i18n keys; server errors hold server text (Q6). */
const clientErrors = ref<Partial<Record<UserFormField, string>>>({})
const serverErrors = ref<Partial<Record<UserFormField, string>>>({})
const submitError = ref<unknown>(null)

const loading = ref(true)
const loadError = ref<unknown>(null)
const saving = ref(false)
const saved = ref(false)

const roles = ref<Role[]>([])
const actor = computed(() => ({ id: auth.user?.id ?? '', roles: auth.roles }))
const roleOptions = computed(() => assignableRoles(actor.value, roles.value))

const dirty = computed(() => !saved.value && isUserFormDirty(initial.value, { ...form }))
useUnsavedChangesGuard(() => dirty.value)

function fieldError(field: UserFormField): string | null {
  const key = clientErrors.value[field]
  return key ? t(key) : (serverErrors.value[field] ?? null)
}

function roleLabel(role: Role): string {
  const key = `roles.${role.name}`
  const translated = t(key)
  return translated === key ? role.label : translated
}

function resetForm(next: UserForm): void {
  initial.value = { ...next, roles: [...next.roles] }
  Object.assign(form, { ...next, roles: [...next.roles] })
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    if (props.id) {
      original.value = await getUser(props.id)
      resetForm(formFromUser(original.value))
    } else {
      resetForm(emptyUserForm())
      roles.value = await listRoles()
    }
  } catch (err) {
    loadError.value = err
  } finally {
    loading.value = false
  }
}

watch(() => props.id, load, { immediate: true })

async function submit(): Promise<void> {
  if (saving.value) return
  submitError.value = null
  serverErrors.value = {}
  clientErrors.value = validateUserForm(form, mode.value)
  if (Object.keys(clientErrors.value).length) return

  saving.value = true
  try {
    let result: User
    if (original.value) {
      const body = buildUpdateBody(original.value, form)
      result = Object.keys(body).length ? await updateUser(original.value.id, body) : original.value
    } else {
      result = await createUser(buildCreateBody(form))
    }
    saved.value = true
    await router.replace({ name: 'admin-user', params: { id: result.id } })
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') serverErrors.value = serverFieldErrors(err.fieldErrors)
    submitError.value = err
  } finally {
    saving.value = false
    form.password = ''
    form.password_confirmation = ''
  }
}

function describedBy(field: UserFormField, hintId?: string): string | undefined {
  const ids = [fieldError(field) ? `user-${field}-error` : null, hintId ?? null].filter(Boolean)
  return ids.length ? ids.join(' ') : undefined
}
</script>

<template>
  <section class="user-form">
    <RouterLink
      :to="original ? { name: 'admin-user', params: { id: original.id } } : { name: 'admin-users' }"
    >
      {{ original ? t('users.backToAccount') : t('users.backToList') }}
    </RouterLink>

    <h1>{{ mode === 'edit' ? t('users.editHeading') : t('users.createHeading') }}</h1>

    <p v-if="loading" role="status">{{ t('common.loading') }}</p>

    <ApiErrorMessage v-else-if="loadError" :error="loadError">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>

    <form v-else novalidate @submit.prevent="submit">
      <ApiErrorMessage v-if="submitError" :error="submitError" />

      <div class="field">
        <label for="user-name">{{ t('users.fields.name') }}</label>
        <input
          id="user-name"
          v-model="form.name"
          type="text"
          maxlength="255"
          autocomplete="off"
          :aria-invalid="fieldError('name') ? 'true' : 'false'"
          :aria-describedby="describedBy('name')"
        />
        <p v-if="fieldError('name')" id="user-name-error" class="field-error">{{ fieldError('name') }}</p>
      </div>

      <div class="field">
        <label for="user-email">{{ t('users.fields.email') }}</label>
        <input
          id="user-email"
          v-model="form.email"
          type="email"
          maxlength="255"
          autocomplete="off"
          :aria-invalid="fieldError('email') ? 'true' : 'false'"
          :aria-describedby="describedBy('email')"
        />
        <p v-if="fieldError('email')" id="user-email-error" class="field-error">{{ fieldError('email') }}</p>
      </div>

      <div class="field">
        <label for="user-phone">{{ t('users.fields.phone') }}</label>
        <input
          id="user-phone"
          v-model="form.phone"
          type="tel"
          maxlength="30"
          autocomplete="off"
          :aria-invalid="fieldError('phone') ? 'true' : 'false'"
          :aria-describedby="describedBy('phone')"
        />
        <p v-if="fieldError('phone')" id="user-phone-error" class="field-error">{{ fieldError('phone') }}</p>
      </div>

      <div class="field">
        <label for="user-employee_no">{{ t('users.fields.employeeNo') }}</label>
        <input
          id="user-employee_no"
          v-model="form.employee_no"
          type="text"
          maxlength="50"
          autocomplete="off"
          :aria-invalid="fieldError('employee_no') ? 'true' : 'false'"
          :aria-describedby="describedBy('employee_no')"
        />
        <p v-if="fieldError('employee_no')" id="user-employee_no-error" class="field-error">
          {{ fieldError('employee_no') }}
        </p>
      </div>

      <fieldset v-if="mode === 'create'" class="roles" :aria-describedby="describedBy('roles')">
        <legend>{{ t('users.fields.roles') }}</legend>
        <label v-for="role in roleOptions" :key="role.name" class="checkbox">
          <input v-model="form.roles" type="checkbox" :value="role.name" />
          {{ roleLabel(role) }}
        </label>
        <p v-if="fieldError('roles')" id="user-roles-error" class="field-error">{{ fieldError('roles') }}</p>
      </fieldset>

      <div class="field">
        <label for="user-password">{{ t('users.fields.password') }}</label>
        <input
          id="user-password"
          v-model="form.password"
          type="password"
          autocomplete="new-password"
          :aria-invalid="fieldError('password') ? 'true' : 'false'"
          :aria-describedby="describedBy('password', 'user-password-hint')"
        />
        <p id="user-password-hint" class="hint">
          {{ mode === 'edit' ? t('users.passwordHintEdit') : t('users.passwordHintCreate') }}
        </p>
        <p v-if="fieldError('password')" id="user-password-error" class="field-error">{{ fieldError('password') }}</p>
      </div>

      <div class="field">
        <label for="user-password_confirmation">{{ t('users.fields.passwordConfirmation') }}</label>
        <input
          id="user-password_confirmation"
          v-model="form.password_confirmation"
          type="password"
          autocomplete="new-password"
          :aria-invalid="fieldError('password_confirmation') ? 'true' : 'false'"
          :aria-describedby="describedBy('password_confirmation')"
        />
        <p
          v-if="fieldError('password_confirmation')"
          id="user-password_confirmation-error"
          class="field-error"
        >
          {{ fieldError('password_confirmation') }}
        </p>
      </div>

      <button type="submit" :disabled="saving">
        {{ saving ? t('common.saving') : mode === 'edit' ? t('users.saveChanges') : t('users.create') }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.user-form {
  max-width: 36rem;
}

.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}

.roles {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
}

.roles legend {
  font-weight: 600;
}

.roles .field-error {
  flex-basis: 100%;
}

.checkbox {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

input[aria-invalid='true'] {
  border-color: var(--color-alert);
}

.field-error {
  margin: 0;
  color: var(--color-alert);
}

.hint {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.875rem;
}
</style>
