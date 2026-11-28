<script setup lang="ts">
import { watchEffect } from 'vue'
import { RouterView } from 'vue-router'
import { locale, locales, setLocale, t, type Locale } from '@/i18n'

watchEffect(() => {
  document.title = t('app.title')
})

function onLocaleChange(event: Event) {
  setLocale((event.target as HTMLSelectElement).value as Locale)
}
</script>

<template>
  <a class="visually-hidden skip-link" href="#main">{{ t('app.skipToContent') }}</a>
  <header class="app-header">
    <span class="app-title">{{ t('app.title') }}</span>
    <label class="locale">
      <span>{{ t('app.language') }}</span>
      <select :value="locale" @change="onLocaleChange">
        <option v-for="code in locales" :key="code" :value="code">{{ code.toUpperCase() }}</option>
      </select>
    </label>
  </header>
  <main id="main" tabindex="-1">
    <RouterView />
  </main>
</template>

<style scoped>
.app-header {
  display: flex;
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
