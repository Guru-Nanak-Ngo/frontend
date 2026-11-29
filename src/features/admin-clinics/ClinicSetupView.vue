<script setup lang="ts">
/**
 * Clinic setup (admins): departments, doctors and their hours, appointment
 * prices, and hospital-wide closures. Each tab checks its own permission; the
 * server enforces every change. The chosen tab is kept in `?tab=` (no data).
 */
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { t } from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import DepartmentsPanel from './DepartmentsPanel.vue'
import ExceptionsPanel from './ExceptionsPanel.vue'
import FeesPanel from './FeesPanel.vue'
import PractitionersPanel from './PractitionersPanel.vue'

type Tab = 'departments' | 'doctors' | 'fees' | 'closures'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const tabs = computed<Tab[]>(() =>
  [
    auth.can('departments.view') ? 'departments' : null,
    auth.can('departments.view') ? 'doctors' : null,
    auth.can('billing.view') ? 'fees' : null,
    auth.can('schedules.view') ? 'closures' : null,
  ].filter((tab): tab is Tab => tab !== null),
)
const active = computed<Tab | null>(() => {
  const wanted = route.query.tab
  return tabs.value.find((tab) => tab === wanted) ?? tabs.value[0] ?? null
})

function select(tab: Tab): void {
  void router.replace({ query: { tab } })
}
</script>

<template>
  <section class="clinics">
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('clinics.heading') }}</h1>
        <p class="page-intro">{{ t('clinics.intro') }}</p>
      </div>
    </div>

    <div class="tabs" role="tablist" :aria-label="t('clinics.heading')">
      <button
        v-for="tab in tabs"
        :key="tab"
        type="button"
        role="tab"
        :aria-selected="active === tab"
        :class="{ secondary: active !== tab }"
        @click="select(tab)"
      >
        {{ t(`clinics.tabs.${tab}`) }}
      </button>
    </div>

    <DepartmentsPanel v-if="active === 'departments'" />
    <PractitionersPanel v-else-if="active === 'doctors'" />
    <FeesPanel v-else-if="active === 'fees'" />
    <ExceptionsPanel v-else-if="active === 'closures'" :can-manage="auth.can('schedules.manage')" />
  </section>
</template>

<style scoped>
.clinics {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
</style>
