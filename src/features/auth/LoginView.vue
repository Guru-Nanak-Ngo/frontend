<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError, apiErrorMessageKey } from '@/api/client'
import { t } from '@/i18n'
import { safeRedirect } from '@/router/guard'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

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
    await auth.login(form.email.trim(), form.password)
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
  <section class="login">
    <h1>{{ t('auth.heading') }}</h1>
    <p>{{ t('auth.intro') }}</p>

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

      <button type="submit" :disabled="saving">
        {{ saving ? t('auth.submitting') : t('auth.submit') }}
      </button>
    </form>
  </section>
</template>

<style scoped>
.login {
  max-width: 24rem;
  margin: var(--space-5) auto;
}

.field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin-bottom: var(--space-3);
}

input {
  min-height: var(--touch-target-min);
  padding: var(--space-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  font: inherit;
}

input[aria-invalid='true'] {
  border-color: var(--color-alert);
}

button {
  min-height: var(--touch-target-min);
  width: 100%;
  border: 0;
  border-radius: var(--radius);
  background: var(--color-brand);
  color: var(--color-brand-contrast);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

button:disabled {
  opacity: 0.7;
  cursor: progress;
}

.field-error {
  margin: 0;
  color: var(--color-alert);
}

.form-error {
  margin-bottom: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-left: 4px solid var(--color-alert);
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
</style>
