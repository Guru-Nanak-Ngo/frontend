<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ApiError, apiErrorMessageKey } from '@/api/client'
import BrandLogo from '@/components/BrandLogo.vue'
import PulseLine from '@/components/PulseLine.vue'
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
      <aside class="login-aside" :aria-label="t('welcome.panel.label')">
        <div class="aside-inner">
          <BrandLogo variant="light" size="4rem" />
          <p class="aside-title">{{ t('app.title') }}</p>
          <p>{{ t('welcome.panel.lead') }}</p>
          <PulseLine class="aside-pulse" />
          <p class="aside-foot">{{ t('welcome.panel.foot') }}</p>
        </div>
      </aside>

      <div class="login-form">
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
      </div>
    </section>
  </div>
</template>

<style scoped>
.login-page {
  display: grid;
  place-items: center;
  padding-top: var(--space-3);
}

.login {
  display: grid;
  grid-template-columns: minmax(15rem, 21rem) minmax(0, 27rem);
  width: min(100%, 58rem);
  overflow: hidden;
  padding: 0;
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-3);
}

.login-aside {
  position: relative;
  overflow: hidden;
  color: var(--color-brand-contrast);
  border-top: 6px solid var(--color-accent);
  background:
    radial-gradient(circle at 85% 10%, rgba(31, 102, 251, 0.7), transparent 55%),
    linear-gradient(160deg, var(--color-brand) 0%, var(--color-brand-dark) 60%, var(--color-brand-deep) 100%);
}

.login-aside::after {
  content: '';
  position: absolute;
  width: 20rem;
  height: 20rem;
  left: -12rem;
  bottom: -10rem;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 50%;
  pointer-events: none;
}

.aside-inner {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  height: 100%;
  padding: var(--space-5) var(--space-4);
}

.aside-title {
  margin: var(--space-2) 0 0;
  color: var(--color-brand-contrast);
  font-size: var(--font-size-xl);
  font-weight: 750;
  letter-spacing: -0.02em;
}

.aside-inner p {
  margin: 0;
  opacity: 0.9;
}

.aside-pulse {
  width: calc(100% + 2 * var(--space-4));
  height: 3rem;
  margin: auto calc(-1 * var(--space-4)) 0;
}

.aside-foot {
  padding-top: var(--space-3);
  border-top: 1px solid rgba(255, 255, 255, 0.24);
  font-size: var(--font-size-sm);
}

.login-form {
  padding: var(--space-5) var(--space-4);
  border-top: 6px solid var(--color-accent);
}

.login-form h1 {
  margin-bottom: var(--space-4);
  text-align: center;
}

.intro {
  margin: 0 0 var(--space-4);
  text-align: center;
  color: var(--color-text-muted);
}

.chosen-role {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  border: 1px solid var(--color-brand-tint);
  border-radius: var(--radius);
  background: var(--color-brand-tint);
}

.chosen-label {
  display: block;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

.chosen-role strong {
  color: var(--color-brand-dark);
}

.change-role {
  margin-left: auto;
  font-size: var(--font-size-sm);
  font-weight: 650;
  white-space: nowrap;
}

.badge {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  flex: none;
  border-radius: var(--radius);
  background: var(--color-accent);
  color: var(--color-accent-contrast);
  font-weight: 800;
}

.field label {
  font-weight: 650;
}

input {
  min-height: var(--touch-target-min);
}

.submit {
  width: 100%;
  min-height: var(--touch-target-min);
  margin-top: var(--space-2);
  font-size: var(--font-size-lg);
}

.form-error {
  margin-bottom: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--color-alert);
  border-left-width: 4px;
  border-radius: var(--radius);
  background: var(--color-alert-surface);
  color: var(--color-alert);
}

.form-error p {
  margin: 0;
}

.request-id {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.footnote {
  margin: var(--space-4) 0 0;
  text-align: center;
  font-size: var(--font-size-sm);
  color: var(--color-text-muted);
}

@media (max-width: 48rem) {
  .login {
    grid-template-columns: 1fr;
    max-width: 30rem;
  }

  .login-aside::after {
    display: none;
  }

  .aside-inner {
    gap: var(--space-2);
    padding: var(--space-4) var(--space-3);
  }

  .aside-title {
    margin-top: 0;
  }

  .aside-inner > p:not(.aside-title):not(.aside-foot),
  .aside-pulse {
    display: none;
  }

  .aside-foot {
    border-top: 0;
  }

  .login-form {
    padding: var(--space-4) var(--space-3);
    border-top: 1px solid var(--color-border);
  }
}
</style>
