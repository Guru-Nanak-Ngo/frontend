<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ApiError, apiErrorMessageKey } from '@/api/client'
import BrandLogo from '@/components/BrandLogo.vue'
import { t } from '@/i18n'
import { safeRedirect } from '@/router/guard'
import { useAuthStore } from '@/stores/auth'
import { parseStaffRole, STAFF_ROLES } from '@/features/welcome/roleCatalog'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

/** Role picked on the landing page, if any. A label only: it grants nothing. */
const chosenRole = computed(() => parseStaffRole(route.query.role))
const chosenRoleCode = computed(() => STAFF_ROLES.find((role) => role.key === chosenRole.value)?.code ?? '')

const form = reactive({ email: '', password: '' })
const fieldErrors = reactive<{ email: string | null; password: string | null }>({ email: null, password: null })
const formError = ref<string | null>(null)
const requestId = ref<string | null>(null)
const saving = ref(false)
const emailInput = ref<HTMLInputElement | null>(null)

onMounted(() => emailInput.value?.focus())

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate(): boolean {
  const email = form.email.trim()
  fieldErrors.email = !email ? t('auth.emailRequired') : EMAIL_PATTERN.test(email) ? null : t('auth.emailInvalid')
  fieldErrors.password = form.password ? null : t('auth.passwordRequired')
  return !fieldErrors.email && !fieldErrors.password
}

function messageFor(err: unknown): string {
  if (!(err instanceof ApiError)) return t('errors.server')
  // Server messages are English only, so show our own translated text.
  if (err.kind === 'validation') return t('auth.invalidCredentials')
  if (err.kind === 'forbidden') return t('auth.suspended')
  return t(apiErrorMessageKey[err.kind])
}

async function submit(): Promise<void> {
  formError.value = null
  requestId.value = null
  if (saving.value || !validate()) return
  saving.value = true
  try {
    await auth.login(form.email.trim(), form.password, chosenRole.value)
    await router.replace(safeRedirect(route.query.redirect) ?? { name: 'home' })
  } catch (err) {
    form.password = ''
    formError.value = messageFor(err)
    requestId.value = err instanceof ApiError && err.kind === 'server' ? err.requestId : null
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="login-page">
    <section class="login card" aria-labelledby="login-heading">
      <div class="brand">
        <BrandLogo variant="full" size="3.75rem" />
      </div>

      <h1 id="login-heading">{{ t('auth.heading') }}</h1>

      <div v-if="chosenRole" class="chosen-role">
        <span class="badge" aria-hidden="true">{{ chosenRoleCode }}</span>
        <span>
          <span class="chosen-label">{{ t('auth.signingInAs') }}</span>
          <strong>{{ t(`roles.${chosenRole}`) }}</strong>
        </span>
        <RouterLink class="change-role" :to="{ name: 'welcome' }">{{ t('auth.changeRole') }}</RouterLink>
      </div>
      <p v-else class="intro">{{ t('auth.intro') }}</p>

      <div v-if="formError" class="form-error" role="alert">
        <p>{{ formError }}</p>
        <p v-if="requestId" class="request-id">{{ t('errors.requestId', { id: requestId }) }}</p>
      </div>

      <form novalidate @submit.prevent="submit">
        <div class="field">
          <label for="login-email">{{ t('auth.email') }}</label>
          <input
            id="login-email"
            ref="emailInput"
            v-model="form.email"
            type="email"
            name="email"
            autocomplete="username"
            :aria-invalid="fieldErrors.email ? 'true' : 'false'"
            :aria-describedby="fieldErrors.email ? 'login-email-error' : undefined"
          />
          <p v-if="fieldErrors.email" id="login-email-error" class="field-error">{{ fieldErrors.email }}</p>
        </div>

        <div class="field">
          <label for="login-password">{{ t('auth.password') }}</label>
          <input
            id="login-password"
            v-model="form.password"
            type="password"
            name="password"
            autocomplete="current-password"
            :aria-invalid="fieldErrors.password ? 'true' : 'false'"
            :aria-describedby="fieldErrors.password ? 'login-password-error' : undefined"
          />
          <p v-if="fieldErrors.password" id="login-password-error" class="field-error">{{ fieldErrors.password }}</p>
        </div>

        <button type="submit" class="submit" :disabled="saving">
          {{ saving ? t('auth.submitting') : t('auth.submit') }}
        </button>
      </form>

      <p class="footnote">
        <RouterLink v-if="!chosenRole" :to="{ name: 'welcome' }">{{ t('auth.chooseRole') }}</RouterLink>
        <span v-else>{{ t('auth.roleIsLabel') }}</span>
      </p>
    </section>
  </div>
</template>

<style scoped>
.login-page {
  display: grid;
  place-items: start center;
  padding-top: var(--space-5);
}

.login {
  width: min(100%, 27rem);
  border-top: 6px solid var(--color-accent);
}

.brand {
  display: flex;
  justify-content: center;
  margin-bottom: var(--space-3);
}

h1 {
  text-align: center;
}

.intro {
  text-align: center;
  color: var(--color-text-muted);
}

.chosen-role {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--color-brand-tint);
}

.chosen-label {
  display: block;
  font-size: 0.8125rem;
  color: var(--color-text-muted);
}

.chosen-role strong {
  color: var(--color-brand-dark);
}

.change-role {
  margin-left: auto;
  font-size: 0.875rem;
}

.badge {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  flex: none;
  border-radius: 50%;
  background: var(--color-accent);
  color: var(--color-accent-contrast);
  font-weight: 800;
}

.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}

label {
  font-weight: 600;
}

input {
  min-height: var(--touch-target-min);
}

input[aria-invalid='true'] {
  border-color: var(--color-alert);
}

.submit {
  width: 100%;
  min-height: var(--touch-target-min);
  font-size: 1.0625rem;
}

.field-error {
  margin: 0;
  color: var(--color-alert);
}

.form-error {
  margin-bottom: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-left: 4px solid var(--color-alert);
  border-radius: var(--radius);
  background: var(--color-alert-surface);
  color: var(--color-alert);
}

.form-error p {
  margin: 0;
}

.request-id {
  color: var(--color-text-muted);
  font-size: 0.875rem;
}

.footnote {
  margin: var(--space-3) 0 0;
  text-align: center;
  font-size: 0.875rem;
  color: var(--color-text-muted);
}
</style>
