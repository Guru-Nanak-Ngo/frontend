<script setup lang="ts">
/** Pass-card state: unassigned, active, expired or void. */
import { computed } from 'vue'
import StatusBadge from '@/components/StatusBadge.vue'
import type { CardState } from '@/domain/cards'
import { t } from '@/i18n'

const props = defineProps<{ state: CardState }>()

const tone = computed(() =>
  props.state === 'active' ? 'success' : props.state === 'unassigned' ? 'neutral' : 'alert',
)
</script>

<template>
  <StatusBadge :label="t(`cards.state.${state}`)" :tone="tone" />
</template>
