<script setup lang="ts">
/** Public landing page: pick your role, then sign in. */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import BrandLogo from '@/components/BrandLogo.vue'
import { t } from '@/i18n'
import { ROLE_GROUPS, STAFF_ROLES } from './roleCatalog'

const groups = computed(() =>
  ROLE_GROUPS.map((group) => ({ group, roles: STAFF_ROLES.filter((role) => role.group === group) })),
)
</script>

<template>
  <div class="welcome">
    <header class="hero card">
      <BrandLogo variant="full" size="5rem" />
      <div class="hero-text">
        <h1>{{ t('welcome.heading') }}</h1>
        <p>{{ t('welcome.intro') }}</p>
      </div>
    </header>

    <section v-for="{ group, roles } in groups" :key="group" class="group" :aria-labelledby="`group-${group}`">
      <h2 :id="`group-${group}`">{{ t(`welcome.groups.${group}`) }}</h2>
      <ul class="tiles" role="list">
        <li v-for="role in roles" :key="role.key">
          <RouterLink class="tile" :to="{ name: 'login', query: { role: role.key } }">
            <span class="badge" aria-hidden="true">{{ role.code }}</span>
            <span class="tile-text">
              <span class="tile-title">{{ t(`roles.${role.key}`) }}</span>
              <span class="tile-desc">{{ t(`roleInfo.${role.key}`) }}</span>
            </span>
            <span class="tile-cta">{{ t('welcome.signIn') }} <span aria-hidden="true">→</span></span>
          </RouterLink>
        </li>
      </ul>
    </section>

    <footer class="notes">
      <p class="patients">{{ t('welcome.patients') }}</p>
      <p class="muted">{{ t('welcome.staffOnly') }}</p>
      <p class="muted">
        <RouterLink :to="{ name: 'login' }">{{ t('welcome.signInWithoutRole') }}</RouterLink>
      </p>
    </footer>
  </div>
</template>

<style scoped>
.welcome {
  max-width: var(--content-max);
  margin: 0 auto;
}

.hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-4) var(--space-5);
  margin-bottom: var(--space-5);
  border-top: 6px solid var(--color-accent);
}

.hero-text h1 {
  margin-bottom: var(--space-1);
}

.hero-text p {
  margin: 0;
  color: var(--color-text-muted);
  font-size: 1.125rem;
}

.group {
  margin-bottom: var(--space-5);
}

.group h2 {
  font-size: 1rem;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--color-text-muted);
  margin: 0 0 var(--space-3);
}

.tiles {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: var(--space-3);
}

.tile {
  height: 100%;
  min-height: 9rem;
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-rows: 1fr auto;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-4);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-1);
  color: var(--color-text);
  text-decoration: none;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    transform 0.15s ease;
}

.tile:hover,
.tile:focus-visible {
  border-color: var(--color-brand);
  box-shadow: var(--shadow-2);
  transform: translateY(-2px);
  color: var(--color-text);
}

.badge {
  grid-row: 1 / span 2;
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: 50%;
  background: var(--color-accent);
  color: var(--color-accent-contrast);
  font-weight: 800;
  letter-spacing: 0.04em;
}

.tile-text {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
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
  grid-column: 2;
  justify-self: start;
  font-weight: 600;
  color: var(--color-brand);
}

.notes {
  text-align: center;
  padding-bottom: var(--space-5);
}

.notes p {
  margin: var(--space-1) 0;
}

.patients {
  display: inline-block;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}

.muted {
  color: var(--color-text-muted);
  font-size: 0.9375rem;
}

@media (prefers-reduced-motion: reduce) {
  .tile:hover,
  .tile:focus-visible {
    transform: none;
  }
}
</style>
