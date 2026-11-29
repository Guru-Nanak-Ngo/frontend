<script setup lang="ts">
/** Layout for the public patient site: no staff header, menu or scan button. */
import { computed, onMounted } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import BrandLogo from '@/components/BrandLogo.vue'
import { locale, locales, setLocale, t, type Locale } from '@/i18n'
import { usePublicBookingStore } from '@/stores/publicBooking'

const booking = usePublicBookingStore()
const hospital = computed(() => booking.config?.hospital ?? null)

onMounted(() => {
  void booking.loadConfig()
})

function onLocaleChange(event: Event) {
  setLocale((event.target as HTMLSelectElement).value as Locale)
}
</script>

<template>
  <a class="visually-hidden skip-link" href="#main">{{ t('app.skipToContent') }}</a>
  <div class="patient-site">
    <header class="patient-header">
      <div class="header-inner">
        <RouterLink class="brand" :to="{ name: 'public-book' }">
          <BrandLogo variant="emblem" />
          <span class="brand-text">
            <span class="brand-name">{{ hospital?.name || t('app.title') }}</span>
            <span class="brand-sub">{{ t('publicBooking.shell.subtitle') }}</span>
          </span>
        </RouterLink>
        <nav class="patient-nav" :aria-label="t('publicBooking.shell.nav')">
          <RouterLink :to="{ name: 'public-book' }" active-class="active">{{ t('publicBooking.shell.book') }}</RouterLink>
          <RouterLink :to="{ name: 'public-manage' }" active-class="active">{{ t('publicBooking.shell.manage') }}</RouterLink>
        </nav>
        <label class="locale">
          <span class="visually-hidden">{{ t('app.language') }}</span>
          <select :value="locale" :aria-label="t('app.language')" @change="onLocaleChange">
            <option v-for="code in locales" :key="code" :value="code">{{ t(`app.languages.${code}`) }}</option>
          </select>
        </label>
      </div>
      <div class="accent-bar" aria-hidden="true"></div>
    </header>

    <main id="main" class="patient-main" tabindex="-1">
      <RouterView />
    </main>

    <footer class="patient-footer">
      <div class="footer-inner">
        <p v-if="hospital?.phone">{{ t('publicBooking.shell.call', { phone: hospital.phone }) }}</p>
        <p v-if="hospital?.email">{{ t('publicBooking.shell.email', { email: hospital.email }) }}</p>
        <p v-if="hospital?.address">{{ hospital.address }}</p>
        <p class="emergency">{{ t('publicBooking.shell.emergency') }}</p>
        <p>
          <RouterLink :to="{ name: 'welcome' }">{{ t('publicBooking.shell.staff') }}</RouterLink>
        </p>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.patient-site {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.patient-header {
  --focus-color: var(--color-accent);
  color: var(--color-brand-contrast);
  background: linear-gradient(120deg, var(--color-brand) 0%, var(--color-brand-dark) 60%, var(--color-brand-deep) 100%);
}

.header-inner,
.footer-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-4);
  max-width: 60rem;
  margin: 0 auto;
  padding: var(--space-2) clamp(var(--space-3), 3vw, var(--space-4));
}

.accent-bar {
  height: 4px;
  background: linear-gradient(90deg, var(--color-accent) 0 33%, var(--color-brand-light) 33% 66%, var(--color-brand) 66%);
}

.brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-right: auto;
  color: inherit;
  text-decoration: none;
}

.brand:hover {
  color: inherit;
}

.brand :deep(.brand-emblem) {
  width: 2.5rem;
  height: 2.5rem;
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-name {
  font-weight: 800;
  font-size: var(--font-size-lg);
}

.brand-sub {
  font-size: var(--font-size-sm);
  opacity: 0.85;
}

.patient-nav {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.patient-nav a {
  display: inline-flex;
  align-items: center;
  min-height: var(--touch-target-min);
  padding: 0 var(--space-3);
  border-radius: 999px;
  color: var(--color-brand-contrast);
  font-weight: 650;
  text-decoration: none;
}

.patient-nav a:hover {
  background: rgba(255, 255, 255, 0.14);
  color: var(--color-brand-contrast);
}

.patient-nav a.active {
  background: var(--color-accent);
  color: var(--color-accent-contrast);
}

.locale select {
  min-height: 2.5rem;
  border-color: rgba(255, 255, 255, 0.6);
  background: rgba(255, 255, 255, 0.1);
  color: var(--color-brand-contrast);
}

.locale select option {
  color: var(--color-text);
}

.patient-main {
  flex: 1;
  width: 100%;
  max-width: 60rem;
  margin: 0 auto;
  padding: var(--space-4) clamp(var(--space-3), 3vw, var(--space-4)) var(--space-6);
}

.patient-footer {
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.footer-inner p {
  margin: 0;
}

.emergency {
  flex-basis: 100%;
  color: var(--color-alert);
  font-weight: 650;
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

@media (max-width: 40rem) {
  .brand-sub {
    display: none;
  }
}
</style>
