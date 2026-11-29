<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { visibleNavItems } from '@/app/navigation'
import BrandLogo from '@/components/BrandLogo.vue'
import ScanResultDialog from '@/components/ScanResultDialog.vue'
import PatientShell from '@/features/public-booking/PatientShell.vue'
import { useScanDialog } from '@/composables/useScanDialog'
import { locale, locales, setLocale, t, type Locale } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
/** Public patient pages get their own shell, never the staff header. */
const patientLayout = computed(() => route.meta.layout === 'patient')

const signedIn = computed(() => auth.isAuthenticated && auth.isWebUser)
/** Every station scans cards from the same button and dialog. */
const canScan = computed(() => signedIn.value && auth.can('tags.scan'))
const { open: scanOpen, openScanDialog, closeScanDialog } = useScanDialog()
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
  <PatientShell v-if="patientLayout" />
  <template v-else>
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
            <button v-if="canScan" type="button" class="scan-card" @click="openScanDialog">
              <span aria-hidden="true">▣</span> {{ t('cards.scan.button') }}
            </button>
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
    <ScanResultDialog v-if="canScan" :open="scanOpen" @close="closeScanDialog" />
  </template>
</template>

<style scoped>
.app-header {
  --focus-color: var(--color-accent);
  position: sticky;
  top: 0;
  z-index: 20;
  color: var(--color-brand-contrast);
  background:
    radial-gradient(30rem 12rem at 12% -4rem, rgba(31, 102, 251, 0.75), transparent 70%),
    linear-gradient(120deg, var(--color-brand) 0%, var(--color-brand-dark) 58%, var(--color-brand-deep) 100%);
  box-shadow: 0 10px 30px rgba(4, 22, 131, 0.22);
}

.header-inner {
  max-width: var(--content-max);
  margin: 0 auto;
  padding: var(--space-2) clamp(var(--space-3), 3vw, var(--space-4));
}

.header-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-4);
  min-height: 3.5rem;
}

.accent-bar {
  height: 4px;
  background: linear-gradient(90deg, var(--color-accent) 0 33%, var(--color-brand-light) 33% 66%, var(--color-brand) 66%);
}

.brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-1) 0;
  color: inherit;
  text-decoration: none;
}

.brand:hover {
  color: inherit;
}

.brand :deep(.brand-emblem) {
  width: 2.75rem;
  height: 2.75rem;
  filter: drop-shadow(0 2px 6px rgba(4, 22, 131, 0.4));
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-name {
  font-weight: 800;
  font-size: var(--font-size-lg);
  letter-spacing: 0.01em;
}

.brand-sub {
  font-size: var(--font-size-sm);
  opacity: 0.82;
}

.menu {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin-top: var(--space-2);
  padding-top: var(--space-2);
  border-top: 1px solid rgba(255, 255, 255, 0.18);
}

.menu a {
  padding: var(--space-2) var(--space-4);
  border: 1px solid transparent;
  border-radius: 999px;
  color: var(--color-brand-contrast);
  text-decoration: none;
  font-weight: 600;
  font-size: var(--font-size-sm);
  white-space: nowrap;
  transition:
    background-color var(--motion-fast) var(--ease),
    border-color var(--motion-fast) var(--ease);
}

.menu a:hover {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.24);
  color: var(--color-brand-contrast);
}

.menu a.active {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: var(--color-accent-contrast);
  font-weight: 750;
}

.header-end {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: auto;
}

.user {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-1) var(--space-2);
  border-radius: 999px;
  color: inherit;
  text-decoration: none;
}

.user:hover {
  background: rgba(255, 255, 255, 0.14);
  color: inherit;
}

.avatar {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  flex: none;
  border: 2px solid rgba(255, 255, 255, 0.5);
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
  font-weight: 650;
  font-size: var(--font-size-sm);
}

.user-role {
  font-size: 0.75rem;
  opacity: 0.85;
}

.scan-card {
  min-height: 2.25rem;
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-accent-contrast);
}

.scan-card:hover:not(:disabled) {
  background: #ffe066;
  border-color: #ffe066;
  color: var(--color-accent-contrast);
}

.sign-out,
.locale select {
  min-height: 2.5rem;
  border-color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.1);
  color: var(--color-brand-contrast);
  box-shadow: none;
}

.sign-out:hover:not(:disabled) {
  background: var(--color-brand-contrast);
  border-color: var(--color-brand-contrast);
  color: var(--color-brand-dark);
}

.locale select {
  padding-inline: var(--space-2);
}

.locale select option {
  color: var(--color-text);
}

.skip-link {
  position: absolute;
  left: var(--space-2);
  top: var(--space-2);
  z-index: 30;
  padding: var(--space-2) var(--space-3);
  background: var(--color-surface);
  color: var(--color-text);
}

@media (max-width: 56rem) {
  .menu {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }

  .menu::-webkit-scrollbar {
    display: none;
  }
}

@media (max-width: 40rem) {
  .header-inner {
    padding: var(--space-2) var(--space-3);
  }

  .brand :deep(.brand-emblem) {
    width: 2.25rem;
    height: 2.25rem;
  }

  .brand-sub,
  .user-text {
    display: none;
  }

  .header-end {
    gap: var(--space-1);
  }

  .sign-out {
    padding-inline: var(--space-2);
  }

  .menu a {
    padding: var(--space-2) var(--space-3);
  }
}
</style>
