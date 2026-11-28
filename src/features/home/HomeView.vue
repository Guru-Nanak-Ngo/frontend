<script setup lang="ts">
/** Signed-in home: greeting, role, and the screens this account can open. */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { visibleNavItems } from '@/app/navigation'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const tiles = computed(() => visibleNavItems(auth.can))
/** Only the account page: this role's clinical screens aren't built yet. */
const onlyAccount = computed(() => tiles.value.every((tile) => !tile.permission))

const roleLabel = (role: string) => {
  const key = `roles.${role}`
  const text = t(key)
  return text === key ? role : text
}

const greetingRole = computed(() => auth.activeRole ?? auth.roles[0] ?? null)
</script>

<template>
  <section class="home">
    <header class="greeting card">
      <div>
        <h1>{{ t('home.greeting', { name: auth.user?.name ?? '' }) }}</h1>
        <p v-if="greetingRole" class="muted">
          {{ t('home.workingAs', { role: roleLabel(greetingRole) }) }}
        </p>
      </div>
      <ul v-if="auth.roles.length > 1" class="role-chips" :aria-label="t('home.yourRoles')">
        <li v-for="role in auth.roles" :key="role" :class="{ active: role === greetingRole }">{{ roleLabel(role) }}</li>
      </ul>
    </header>

    <div v-if="auth.chosenRoleMissing && auth.chosenRole" class="role-warning" role="alert">
      {{
        t('home.roleMissing', {
          chosen: roleLabel(auth.chosenRole),
          actual: auth.roles.map(roleLabel).join(', ') || t('common.none'),
        })
      }}
    </div>

    <h2 class="section-title">{{ t('home.yourScreens') }}</h2>
    <ul class="tiles" role="list">
      <li v-for="tile in tiles" :key="tile.to">
        <RouterLink class="tile" :to="tile.to">
          <span class="tile-title">{{ t(tile.labelKey) }}</span>
          <span class="tile-desc">{{ t(tile.descriptionKey) }}</span>
          <span class="tile-cta" aria-hidden="true">→</span>
        </RouterLink>
      </li>
    </ul>

    <p v-if="onlyAccount" class="coming-soon">{{ t('home.comingSoon') }}</p>
  </section>
</template>

<style scoped>
.home {
  max-width: var(--content-max);
  margin: 0 auto;
}

.greeting {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
  border-left: 6px solid var(--color-accent);
}

.greeting h1 {
  margin: 0;
}

.muted {
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
}

.role-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  list-style: none;
  margin: 0;
  padding: 0;
}

.role-chips li {
  padding: var(--space-1) var(--space-3);
  border-radius: 999px;
  background: var(--color-surface-muted);
  border: 1px solid var(--color-border);
  font-size: 0.875rem;
}

.role-chips li.active {
  background: var(--color-brand);
  border-color: var(--color-brand);
  color: var(--color-brand-contrast);
}

.role-warning {
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  border-left: 4px solid var(--color-warning);
  border-radius: var(--radius);
  background: var(--color-warning-surface);
  color: var(--color-warning);
}

.section-title {
  font-size: 1.125rem;
}

.tiles {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
  gap: var(--space-3);
}

.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  height: 100%;
  min-height: 7.5rem;
  padding: var(--space-4);
  padding-right: var(--space-6);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-1);
  color: var(--color-text);
  text-decoration: none;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.tile:hover,
.tile:focus-visible {
  border-color: var(--color-brand);
  box-shadow: var(--shadow-2);
  color: var(--color-text);
}

.tile-title {
  font-weight: 700;
  font-size: 1.125rem;
  color: var(--color-brand-dark);
}

.tile-desc {
  color: var(--color-text-muted);
  font-size: 0.9375rem;
}

.tile-cta {
  position: absolute;
  right: var(--space-4);
  top: var(--space-4);
  color: var(--color-brand);
  font-size: 1.25rem;
}

.coming-soon {
  margin-top: var(--space-4);
  color: var(--color-text-muted);
}
</style>
