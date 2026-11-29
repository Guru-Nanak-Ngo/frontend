<script setup lang="ts">
/** Public landing page: pick your role, then sign in. */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import BrandLogo from '@/components/BrandLogo.vue'
import PulseLine from '@/components/PulseLine.vue'
import { t } from '@/i18n'
import { ROLE_GROUPS, STAFF_ROLES } from './roleCatalog'

const highlights = ['rightPatient', 'roles', 'languages'] as const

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
          <li
            v-for="(role, index) in roles"
            :key="role.key"
            :style="{ '--i': index }"
          >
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
        <p class="patients">
          {{ t('welcome.patients') }}
          <RouterLink class="book-online" :to="{ name: 'public-book' }">{{ t('welcome.bookOnline') }} →</RouterLink>
        </p>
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
  grid-template-columns: minmax(18rem, 23rem) minmax(0, 1fr);
  gap: clamp(var(--space-4), 4vw, var(--space-6));
  max-width: var(--content-max);
  margin: 0 auto;
  align-items: start;
}

/* Side panel */
.panel {
  position: sticky;
  top: calc(6.25rem + var(--space-3));
  overflow: hidden;
  color: var(--color-brand-contrast);
  border-color: rgba(255, 255, 255, 0.18);
  border-radius: var(--radius-xl);
  background:
    radial-gradient(circle at 85% 8%, rgba(31, 102, 251, 0.7), transparent 52%),
    radial-gradient(circle at 10% 92%, rgba(250, 207, 7, 0.16), transparent 45%),
    linear-gradient(160deg, var(--color-brand) 0%, var(--color-brand-dark) 58%, var(--color-brand-deep) 100%);
  box-shadow: var(--shadow-3);
}

.panel::before,
.panel::after {
  content: '';
  position: absolute;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 50%;
  pointer-events: none;
}

.panel::before {
  width: 22rem;
  height: 22rem;
  right: -12rem;
  top: -8rem;
}

.panel::after {
  width: 16rem;
  height: 16rem;
  left: -10rem;
  bottom: -9rem;
}

.panel-inner {
  position: relative;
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
  font-size: clamp(1.75rem, 1.4rem + 1.5vw, 2.25rem);
  font-weight: 800;
  letter-spacing: -0.03em;
}

.panel-lead {
  margin: 0;
  font-size: var(--font-size-lg);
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
  font-size: var(--font-size-sm);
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
  border-top: 1px solid rgba(255, 255, 255, 0.24);
  font-size: var(--font-size-sm);
  opacity: 0.85;
}

/* Role chooser */
.choose-head {
  margin-bottom: var(--space-5);
}

.choose-head h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--font-size-xl);
  font-weight: 750;
  letter-spacing: -0.025em;
}

.choose-head p {
  margin: 0;
  color: var(--color-text-muted);
}

.group {
  margin-bottom: var(--space-5);
}

.group h3 {
  margin: 0 0 var(--space-3);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--color-border);
  color: var(--color-text-muted);
  font-size: 0.8125rem;
  font-weight: 750;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}

.tiles {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
  gap: var(--space-3);
}

.tiles li {
  animation: rise-in var(--motion) var(--ease) both;
  animation-delay: calc(var(--i, 0) * 40ms);
}

.tile {
  position: relative;
  height: 100%;
  min-height: 10rem;
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-rows: 1fr auto;
  gap: var(--space-3);
  overflow: hidden;
  padding: var(--space-4);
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

.tile::after {
  content: '';
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  background: linear-gradient(90deg, var(--color-accent), var(--color-brand-light));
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

.tile:hover::after,
.tile:focus-visible::after {
  transform: scaleX(1);
}

.badge {
  grid-row: 1 / span 2;
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border-radius: var(--radius);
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
  font-weight: 750;
  font-size: var(--font-size-lg);
  color: var(--color-brand-dark);
}

.tile-desc {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.tile-cta {
  grid-column: 2;
  justify-self: start;
  font-size: var(--font-size-sm);
  font-weight: 700;
  color: var(--color-brand);
}

.notes {
  text-align: center;
  padding-bottom: var(--space-4);
}

.notes p {
  margin: var(--space-2) 0;
}

.book-online {
  margin-left: var(--space-2);
  font-weight: 700;
}

.patients {
  display: inline-block;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-brand-tint);
  border-radius: 999px;
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}

.muted {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

@media (max-width: 56rem) {
  .welcome {
    grid-template-columns: 1fr;
  }

  /* Relative (not static) keeps the decorative rings inside the panel's clip. */
  .panel {
    position: relative;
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

  .highlights,
  .panel-foot {
    display: none;
  }

  .choose-head {
    margin-bottom: var(--space-4);
  }
}

@media (max-width: 30rem) {
  .tile {
    grid-template-columns: 1fr;
    min-height: 0;
  }

  .badge {
    grid-row: auto;
    width: 2.5rem;
    height: 2.5rem;
  }

  .tile-cta {
    grid-column: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .tile:hover,
  .tile:focus-visible {
    transform: none;
  }
}
</style>
