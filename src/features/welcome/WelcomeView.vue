<script setup lang="ts">
/** Public landing page: pick your role, then sign in. */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import BrandLogo from '@/components/BrandLogo.vue'
import PulseLine from '@/components/PulseLine.vue'
import { t } from '@/i18n'
import { ROLE_GROUPS, STAFF_ROLES } from './roleCatalog'

const highlights = ['rightPatient', 'staffDecide', 'roles', 'languages'] as const

const groups = computed(() =>
  ROLE_GROUPS.map((group) => ({ group, roles: STAFF_ROLES.filter((role) => role.group === group) })),
)
</script>

<template>
  <div class="welcome">
    <aside class="panel" :aria-label="t('welcome.panel.label')">
      <div class="panel-inner">
        <BrandLogo variant="light" size="4.5rem" />
        <h1 class="panel-title">{{ t('welcome.heading') }}</h1>
        <p class="panel-lead">{{ t('welcome.panel.lead') }}</p>

        <PulseLine class="panel-pulse" />

        <ul class="highlights" role="list">
          <li v-for="item in highlights" :key="item">
            <span class="dot" aria-hidden="true"></span>
            <span>
              <strong>{{ t(`welcome.panel.points.${item}.title`) }}</strong>
              <span class="point-text">{{ t(`welcome.panel.points.${item}.text`) }}</span>
            </span>
          </li>
        </ul>

        <p class="panel-foot">{{ t('welcome.panel.foot') }}</p>
      </div>
    </aside>

    <div class="choose">
      <header class="choose-head">
        <h2>{{ t('welcome.intro') }}</h2>
        <p>{{ t('welcome.chooseHint') }}</p>
      </header>

      <section v-for="{ group, roles } in groups" :key="group" class="group" :aria-labelledby="`group-${group}`">
        <h3 :id="`group-${group}`">{{ t(`welcome.groups.${group}`) }}</h3>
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
  </div>
</template>

<style scoped>
.welcome {
  display: grid;
  grid-template-columns: minmax(16rem, 21rem) 1fr;
  gap: var(--space-5);
  max-width: var(--content-max);
  margin: 0 auto;
  align-items: start;
}

/* Side panel */
.panel {
  position: sticky;
  top: var(--space-4);
  border-radius: var(--radius-lg);
  overflow: hidden;
  color: var(--color-brand-contrast);
  background:
    radial-gradient(circle at 85% 10%, rgba(31, 102, 251, 0.55), transparent 55%),
    linear-gradient(160deg, var(--color-brand) 0%, var(--color-brand-dark) 60%, #041683 100%);
  box-shadow: var(--shadow-2);
}

.panel-inner {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5) var(--space-4);
  border-top: 6px solid var(--color-accent);
}

.panel-inner > :first-child {
  align-self: flex-start;
}

.panel-title {
  margin: var(--space-2) 0 0;
  color: var(--color-brand-contrast);
  font-size: 1.5rem;
}

.panel-lead {
  margin: 0;
  opacity: 0.92;
}

.panel-pulse {
  margin: var(--space-1) calc(-1 * var(--space-4));
  width: calc(100% + 2 * var(--space-4));
}

.highlights {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.highlights li {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
}

.highlights strong {
  display: block;
}

.point-text {
  display: block;
  font-size: 0.9375rem;
  opacity: 0.88;
}

.dot {
  flex: none;
  width: 0.75rem;
  height: 0.75rem;
  margin-top: 0.4rem;
  border-radius: 50%;
  background: var(--color-accent);
  box-shadow: 0 0 0 4px rgba(250, 207, 7, 0.25);
}

.panel-foot {
  margin: var(--space-2) 0 0;
  padding-top: var(--space-3);
  border-top: 1px solid rgba(255, 255, 255, 0.2);
  font-size: 0.875rem;
  opacity: 0.85;
}

/* Role chooser */
.choose-head {
  margin-bottom: var(--space-4);
}

.choose-head h2 {
  margin: 0 0 var(--space-1);
  font-size: 1.5rem;
}

.choose-head p {
  margin: 0;
  color: var(--color-text-muted);
}

@media (max-width: 56rem) {
  .welcome {
    grid-template-columns: 1fr;
  }

  .panel {
    position: static;
  }

  /* Small screens: keep the panel short so the role tiles stay in view. */
  .panel-inner {
    padding: var(--space-4) var(--space-3);
    gap: var(--space-2);
  }

  .panel-pulse {
    margin: 0 calc(-1 * var(--space-3));
    width: calc(100% + 2 * var(--space-3));
    height: 3rem;
  }

  .panel-lead,
  .highlights,
  .panel-foot {
    display: none;
  }
}

.group {
  margin-bottom: var(--space-5);
}

.group h3 {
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
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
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
