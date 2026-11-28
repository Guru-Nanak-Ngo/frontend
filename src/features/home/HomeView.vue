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
      <div class="greeting-copy">
        <span class="greeting-mark" aria-hidden="true"></span>
        <div>
          <h1>{{ t('home.greeting', { name: auth.user?.name ?? '' }) }}</h1>
          <p v-if="greetingRole" class="muted">
            {{ t('home.workingAs', { role: roleLabel(greetingRole) }) }}
          </p>
        </div>
      </div>
      <ul v-if="auth.roles.length > 1" class="role-chips" :aria-label="t('home.yourRoles')">
        <li v-for="role in auth.roles" :key="role" :class="{ active: role === greetingRole }">{{ roleLabel(role) }}</li>
      </ul>
    </header>

    <div v-if="auth.chosenRoleMissing && auth.chosenRole" class="warning" role="alert">
      {{
        t('home.roleMissing', {
          chosen: roleLabel(auth.chosenRole),
          actual: auth.roles.map(roleLabel).join(', ') || t('common.none'),
        })
      }}
    </div>

    <h2 class="section-title">{{ t('home.yourScreens') }}</h2>
    <ul class="tiles" role="list">
      <li v-for="(tile, index) in tiles" :key="tile.to" :style="{ '--i': index }">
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
  animation: rise-in var(--motion) var(--ease) both;
}

.greeting {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  overflow: hidden;
  margin-bottom: var(--space-5);
  padding: var(--space-5);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-2);
}

.greeting::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 6px;
  background: linear-gradient(180deg, var(--color-accent), var(--color-brand-light));
}

.greeting-copy {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.greeting-mark {
  width: 3rem;
  height: 3rem;
  flex: none;
  border-radius: var(--radius);
  background: var(--color-brand-tint);
  box-shadow: inset 0 0 0 1px var(--color-border);
}

.greeting-mark::after {
  content: '';
  display: block;
  width: 1.5rem;
  height: 1.5rem;
  margin: 0.75rem;
  border: 3px solid var(--color-brand);
  border-top-color: var(--color-accent);
  border-radius: 50%;
}

.greeting h1 {
  margin: 0;
  font-size: var(--font-size-2xl);
  font-weight: 780;
  letter-spacing: -0.03em;
}

.muted {
  margin: var(--space-1) 0 0;
  color: var(--color-text-muted);
  max-width: none;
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
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: 999px;
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-weight: 600;
}

.role-chips li.active {
  background: var(--color-brand);
  border-color: var(--color-brand);
  color: var(--color-brand-contrast);
}

.section-title {
  margin: 0 0 var(--space-3);
  font-size: var(--font-size-xl);
  font-weight: 750;
  letter-spacing: -0.025em;
}

.tiles {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
  gap: var(--space-3);
}

.tiles li {
  animation: rise-in var(--motion) var(--ease) both;
  animation-delay: calc(var(--i, 0) * 50ms);
}

.tile {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  height: 100%;
  min-height: 9rem;
  overflow: hidden;
  padding: var(--space-4);
  padding-right: var(--space-6);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-1);
  color: var(--color-text);
  text-decoration: none;
  transition:
    border-color var(--motion) var(--ease),
    box-shadow var(--motion) var(--ease),
    transform var(--motion) var(--ease);
}

.tile::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: linear-gradient(90deg, var(--color-brand), var(--color-brand-light));
  transform: scaleX(0);
  transform-origin: left;
  transition: transform var(--motion) var(--ease);
}

.tile:hover,
.tile:focus-visible {
  border-color: var(--color-brand);
  box-shadow: var(--shadow-3);
  transform: translateY(-3px);
  color: var(--color-text);
}

.tile:hover::before,
.tile:focus-visible::before {
  transform: scaleX(1);
}

.tile-title {
  font-weight: 750;
  font-size: var(--font-size-lg);
  color: var(--color-brand-dark);
}

.tile-desc {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.tile-cta {
  position: absolute;
  right: var(--space-4);
  top: var(--space-4);
  color: var(--color-brand);
  font-size: 1.35rem;
  transition: transform var(--motion) var(--ease);
}

.tile:hover .tile-cta,
.tile:focus-visible .tile-cta {
  transform: translateX(3px);
}

.coming-soon {
  margin-top: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px dashed var(--color-border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

@media (max-width: 40rem) {
  .greeting {
    padding: var(--space-4) var(--space-3);
  }

  .greeting-copy {
    gap: var(--space-3);
  }

  .greeting-mark {
    width: 2.5rem;
    height: 2.5rem;
  }

  .greeting-mark::after {
    width: 1.25rem;
    height: 1.25rem;
    margin: 0.625rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tile:hover,
  .tile:focus-visible {
    transform: none;
  }
}
</style>
