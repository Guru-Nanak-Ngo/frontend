<script setup lang="ts">
/** The signed-in user's own account: profile, change password, sign out everywhere. */
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { changePassword } from '@/api/auth'
import { ApiError } from '@/api/client'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'
import {
  emptyPasswordChangeForm,
  isPasswordFormDirty,
  passwordServerErrors,
  validatePasswordChange,
  type PasswordChangeField,
} from './passwordRules'

const auth = useAuthStore()
const router = useRouter()

const form = reactive(emptyPasswordChangeForm())
const clientErrors = ref<Partial<Record<PasswordChangeField, string>>>({})
const serverErrors = ref<Partial<Record<PasswordChangeField, string>>>({})
const passwordError = ref<unknown>(null)
const passwordSaving = ref(false)
const passwordNotice = ref<string | null>(null)

const confirmingSignOutAll = ref(false)
const signingOutAll = ref(false)
const signOutAllError = ref<unknown>(null)

useUnsavedChangesGuard(() => isPasswordFormDirty(form))

const roleLabels = computed(() =>
  auth.roles
    .map((role) => {
      const key = `roles.${role}`
      const translated = t(key)
      return translated === key ? role : translated
    })
    .join(', '),
)

function fieldError(field: PasswordChangeField): string | null {
  const key = clientErrors.value[field]
  return key ? t(key) : (serverErrors.value[field] ?? null)
}

function describedBy(field: PasswordChangeField, hintId?: string): string | undefined {
  const ids = [fieldError(field) ? `account-${field}-error` : null, hintId ?? null].filter(Boolean)
  return ids.length ? ids.join(' ') : undefined
}

async function submitPassword(): Promise<void> {
  if (passwordSaving.value) return
  passwordError.value = null
  passwordNotice.value = null
  serverErrors.value = {}
  clientErrors.value = validatePasswordChange(form)
  if (Object.keys(clientErrors.value).length) return

  passwordSaving.value = true
  try {
    await changePassword(form.current_password, form.password, form.password_confirmation)
    passwordNotice.value = t('account.password.changed')
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation') serverErrors.value = passwordServerErrors(err.fieldErrors)
    passwordError.value = err
  } finally {
    // Never keep passwords in memory longer than needed.
    Object.assign(form, emptyPasswordChangeForm())
    passwordSaving.value = false
  }
}

async function signOutEverywhere(): Promise<void> {
  if (signingOutAll.value) return
  signingOutAll.value = true
  signOutAllError.value = null
  try {
    await auth.logoutAll()
    await router.replace({ name: 'welcome' })
  } catch (err) {
    signOutAllError.value = err
  } finally {
    signingOutAll.value = false
  }
}
</script>

<template>
  <section class="account">
    <h1>{{ t('account.heading') }}</h1>

    <dl v-if="auth.user" class="details">
      <dt>{{ t('users.fields.name') }}</dt>
      <dd>{{ auth.user.name }}</dd>
      <dt>{{ t('users.fields.email') }}</dt>
      <dd>{{ auth.user.email }}</dd>
      <dt>{{ t('users.fields.employeeNo') }}</dt>
      <dd>{{ auth.user.employee_no ?? t('common.none') }}</dd>
      <dt>{{ t('users.fields.roles') }}</dt>
      <dd>{{ roleLabels || t('common.none') }}</dd>
      <dt>{{ t('users.fields.lastLogin') }}</dt>
      <dd>{{ formatDateTime(auth.user.last_login_at) ?? t('users.never') }}</dd>
    </dl>
    <p class="hint">{{ t('account.profileHint') }}</p>

    <section class="panel" aria-labelledby="password-heading">
      <h2 id="password-heading">{{ t('account.password.heading') }}</h2>
      <p class="hint">{{ t('account.password.intro') }}</p>

      <p v-if="passwordNotice" class="notice" role="status">{{ passwordNotice }}</p>
      <ApiErrorMessage v-if="passwordError" :error="passwordError" />

      <form novalidate @submit.prevent="submitPassword">
        <!-- Lets password managers match the account. -->
        <input type="text" class="visually-hidden" autocomplete="username" :value="auth.user?.email ?? ''" readonly tabindex="-1" aria-hidden="true" />

        <div class="field">
          <label for="account-current_password">{{ t('account.password.current') }}</label>
          <input
            id="account-current_password"
            v-model="form.current_password"
            type="password"
            autocomplete="current-password"
            :aria-invalid="fieldError('current_password') ? 'true' : 'false'"
            :aria-describedby="describedBy('current_password')"
          />
          <p v-if="fieldError('current_password')" id="account-current_password-error" class="field-error">
            {{ fieldError('current_password') }}
          </p>
        </div>

        <div class="field">
          <label for="account-password">{{ t('account.password.new') }}</label>
          <input
            id="account-password"
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            :aria-invalid="fieldError('password') ? 'true' : 'false'"
            :aria-describedby="describedBy('password', 'account-password-hint')"
          />
          <p id="account-password-hint" class="hint">{{ t('account.password.rules') }}</p>
          <p v-if="fieldError('password')" id="account-password-error" class="field-error">
            {{ fieldError('password') }}
          </p>
        </div>

        <div class="field">
          <label for="account-password_confirmation">{{ t('account.password.confirm') }}</label>
          <input
            id="account-password_confirmation"
            v-model="form.password_confirmation"
            type="password"
            autocomplete="new-password"
            :aria-invalid="fieldError('password_confirmation') ? 'true' : 'false'"
            :aria-describedby="describedBy('password_confirmation')"
          />
          <p v-if="fieldError('password_confirmation')" id="account-password_confirmation-error" class="field-error">
            {{ fieldError('password_confirmation') }}
          </p>
        </div>

        <button type="submit" :disabled="passwordSaving">
          {{ passwordSaving ? t('common.saving') : t('account.password.submit') }}
        </button>
      </form>
    </section>

    <section class="panel" aria-labelledby="devices-heading">
      <h2 id="devices-heading">{{ t('account.devices.heading') }}</h2>
      <p class="hint">{{ t('account.devices.intro') }}</p>
      <ApiErrorMessage v-if="signOutAllError" :error="signOutAllError" />
      <button
        v-if="!confirmingSignOutAll"
        type="button"
        :aria-expanded="confirmingSignOutAll"
        @click="confirmingSignOutAll = true"
      >
        {{ t('account.devices.signOutAll') }}
      </button>
      <div v-else class="confirm">
        <p>{{ t('account.devices.warning') }}</p>
        <div class="confirm-buttons">
          <button type="button" class="danger" :disabled="signingOutAll" @click="signOutEverywhere">
            {{ signingOutAll ? t('account.devices.signingOut') : t('account.devices.confirm') }}
          </button>
          <button type="button" :disabled="signingOutAll" @click="confirmingSignOutAll = false">
            {{ t('common.cancel') }}
          </button>
        </div>
      </div>
    </section>
  </section>
</template>

<style scoped>
.account {
  max-width: 40rem;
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

.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
  max-width: 24rem;
}

input[aria-invalid='true'] {
  border-color: var(--color-alert);
}

.field-error {
  margin: 0;
  color: var(--color-alert);
}

.hint {
  margin: 0 0 var(--space-2);
  color: var(--color-text-muted);
  font-size: 0.875rem;
}

.notice {
  padding: var(--space-2) var(--space-3);
  border-left: 4px solid var(--color-success);
  background: var(--color-success-surface);
  color: var(--color-success);
}

.confirm {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.confirm p {
  margin: 0;
}

.confirm-buttons {
  display: flex;
  gap: var(--space-2);
}
</style>
