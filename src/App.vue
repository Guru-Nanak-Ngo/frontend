<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { RouterLink, RouterView, useRouter } from 'vue-router'
import { locale, locales, setLocale, t, type Locale } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()

/** Menu entries. Add one per module; `permission` hides it from users who lack it. */
const navItems: { to: string; labelKey: string; permission?: string }[] = [
  { to: '/', labelKey: 'nav.home' },
  { to: '/admin/users', labelKey: 'nav.users', permission: 'users.view' },
  { to: '/admin/roles', labelKey: 'nav.roles', permission: 'roles.view' },
  { to: '/admin/audit-logs', labelKey: 'nav.auditLogs', permission: 'audit_logs.view' },
]

const visibleNav = computed(() =>
  auth.isAuthenticated && auth.isWebUser
    ? navItems.filter((item) => !item.permission || auth.can(item.permission))
    : [],
)

const roleLabels = computed(() => auth.roles.map((role) => t(`roles.${role}`)).join(', '))

watchEffect(() => {
  document.title = t('app.title')
})

function onLocaleChange(event: Event) {
  setLocale((event.target as HTMLSelectElement).value as Locale)
}

async function signOut() {
  await auth.logout()
  await router.replace({ name: 'login' })
}
</script>

<template>
  <a class="visually-hidden skip-link" href="#main">{{ t('app.skipToContent') }}</a>
  <header class="app-header">
    <span class="app-title">{{ t('app.title') }}</span>

    <nav v-if="visibleNav.length" :aria-label="t('app.mainNav')">
      <RouterLink v-for="item in visibleNav" :key="item.to" :to="item.to">{{ t(item.labelKey) }}</RouterLink>
    </nav>

    <div class="header-end">
      <span v-if="auth.user" class="user">
        {{ t('auth.signedInAs', { name: auth.user.name }) }}
        <span v-if="roleLabels" class="roles">({{ roleLabels }})</span>
      </span>
      <RouterLink v-if="auth.isAuthenticated && auth.isWebUser" class="account-link" :to="{ name: 'account' }">
        {{ t('nav.account') }}
      </RouterLink>
      <button v-if="auth.isAuthenticated" type="button" class="sign-out" @click="signOut">
        {{ t('auth.signOut') }}
      </button>
      <label class="locale">
        <span>{{ t('app.language') }}</span>
        <select :value="locale" @change="onLocaleChange">
          <option v-for="code in locales" :key="code" :value="code">{{ code.toUpperCase() }}</option>
        </select>
      </label>
    </div>
  </header>
  <main id="main" tabindex="-1">
    <RouterView />
  </main>
</template>

<style scoped>
.app-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  background: var(--color-brand);
  color: var(--color-brand-contrast);
}

.app-title {
  font-weight: 600;
}

nav {
  display: flex;
  gap: var(--space-3);
}

nav a {
  color: var(--color-brand-contrast);
}

.header-end {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.roles {
  opacity: 0.9;
}

.account-link {
  color: var(--color-brand-contrast);
}

.sign-out {
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--color-brand-contrast);
  border-radius: var(--radius);
  background: transparent;
  color: var(--color-brand-contrast);
  font: inherit;
  cursor: pointer;
}

.locale {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

main {
  padding: var(--space-4) var(--space-3);
}

.skip-link {
  position: absolute;
  left: var(--space-2);
  top: var(--space-2);
  padding: var(--space-2);
  background: var(--color-surface);
  color: var(--color-text);
}
</style>
