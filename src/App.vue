<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { RouterLink, RouterView, useRouter } from 'vue-router'
import { visibleNavItems } from '@/app/navigation'
import BrandLogo from '@/components/BrandLogo.vue'
import { locale, locales, setLocale, t, type Locale } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()

const signedIn = computed(() => auth.isAuthenticated && auth.isWebUser)
const menu = computed(() => (signedIn.value ? visibleNavItems(auth.can).filter((item) => item.inMenu) : []))

const roleLabel = (role: string) => {
  const key = `roles.${role}`
  const text = t(key)
  return text === key ? role : text
}
const headerRole = computed(() => {
  const role = auth.activeRole ?? auth.roles[0]
  return role ? roleLabel(role) : ''
})

watchEffect(() => {
  document.title = t('app.title')
})

function onLocaleChange(event: Event) {
  setLocale((event.target as HTMLSelectElement).value as Locale)
}

async function signOut() {
  await auth.logout()
  await router.replace({ name: 'welcome' })
}
</script>

<template>
  <a class="visually-hidden skip-link" href="#main">{{ t('app.skipToContent') }}</a>
  <header class="app-header">
    <div class="header-inner">
      <div class="header-top">
        <RouterLink class="brand" :to="signedIn ? { name: 'home' } : { name: 'welcome' }">
          <BrandLogo variant="emblem" />
          <span class="brand-text">
            <span class="brand-name">{{ t('app.title') }}</span>
            <span class="brand-sub">{{ t('app.subtitle') }}</span>
          </span>
        </RouterLink>

        <div class="header-end">
          <RouterLink v-if="signedIn && auth.user" class="user" :to="{ name: 'account' }" :title="t('nav.account')">
            <span class="avatar" aria-hidden="true">{{ auth.user.name.trim().charAt(0).toUpperCase() }}</span>
            <span class="user-text">
              <span class="user-name">{{ auth.user.name }}</span>
              <span v-if="headerRole" class="user-role">{{ headerRole }}</span>
            </span>
            <span class="visually-hidden">{{ t('nav.account') }}</span>
          </RouterLink>
          <button v-if="auth.isAuthenticated" type="button" class="sign-out" @click="signOut">
            {{ t('auth.signOut') }}
          </button>
          <label class="locale">
            <span class="visually-hidden">{{ t('app.language') }}</span>
            <select :value="locale" :aria-label="t('app.language')" @change="onLocaleChange">
              <option v-for="code in locales" :key="code" :value="code">{{ t(`app.languages.${code}`) }}</option>
            </select>
          </label>
        </div>
      </div>

      <nav v-if="menu.length" class="menu" :aria-label="t('app.mainNav')">
        <RouterLink :to="{ name: 'home' }" exact-active-class="active">{{ t('nav.home') }}</RouterLink>
        <RouterLink v-for="item in menu" :key="item.to" :to="item.to" active-class="active">
          {{ t(item.labelKey) }}
        </RouterLink>
      </nav>
    </div>
    <div class="accent-bar" aria-hidden="true"></div>
  </header>
  <main id="main" tabindex="-1">
    <RouterView />
  </main>
</template>

<style scoped>
.app-header {
  --focus-color: var(--color-accent);
  background: var(--color-brand-dark);
  color: var(--color-brand-contrast);
  box-shadow: 0 2px 8px rgba(6, 33, 180, 0.25);
}

.header-inner {
  max-width: var(--content-max);
  margin: 0 auto;
  padding: var(--space-2) var(--space-3);
}

.header-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
}

.accent-bar {
  height: 4px;
  background: linear-gradient(90deg, var(--color-accent) 0 33%, var(--color-brand-light) 33% 66%, var(--color-brand) 66%);
}

.brand {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: inherit;
  text-decoration: none;
}

.brand:hover {
  color: inherit;
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-name {
  font-weight: 800;
  font-size: 1.0625rem;
  letter-spacing: 0.01em;
}

.brand-sub {
  font-size: 0.75rem;
  opacity: 0.85;
}

.menu {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid rgba(255, 255, 255, 0.15);
}

.menu a {
  padding: var(--space-1) var(--space-3);
  border-radius: 999px;
  color: var(--color-brand-contrast);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9375rem;
}

.menu a:hover {
  background: rgba(255, 255, 255, 0.12);
  color: var(--color-brand-contrast);
}

.menu a.active {
  background: var(--color-accent);
  color: var(--color-accent-contrast);
}

.header-end {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-left: auto;
}

.user {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius);
  color: inherit;
  text-decoration: none;
}

.user:hover {
  background: rgba(255, 255, 255, 0.12);
  color: inherit;
}

.avatar {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  background: var(--color-accent);
  color: var(--color-accent-contrast);
  font-weight: 800;
}

.user-text {
  display: flex;
  flex-direction: column;
  line-height: 1.2;
}

.user-name {
  font-weight: 600;
  font-size: 0.9375rem;
}

.user-role {
  font-size: 0.75rem;
  opacity: 0.85;
}

.sign-out {
  min-height: 2.25rem;
  border-color: rgba(255, 255, 255, 0.7);
  background: transparent;
  color: var(--color-brand-contrast);
}

.sign-out:hover:not(:disabled) {
  background: var(--color-brand-contrast);
  border-color: var(--color-brand-contrast);
  color: var(--color-brand-dark);
}

.locale select {
  min-height: 2.25rem;
  border-color: rgba(255, 255, 255, 0.5);
  background: transparent;
  color: var(--color-brand-contrast);
}

.locale select option {
  color: var(--color-text);
}

main {
  padding: var(--space-5) var(--space-3);
}

main > :deep(section),
main > :deep(div) {
  max-width: var(--content-max);
  margin-left: auto;
  margin-right: auto;
}

.skip-link {
  position: absolute;
  left: var(--space-2);
  top: var(--space-2);
  z-index: 10;
  padding: var(--space-2);
  background: var(--color-surface);
  color: var(--color-text);
}

@media (max-width: 40rem) {
  .user-text {
    display: none;
  }
}
</style>
