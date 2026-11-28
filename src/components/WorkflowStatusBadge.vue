<script setup lang="ts">
/** Translated, coloured badge for a visit, lab or theatre status. */
import { computed } from 'vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { t } from '@/i18n'
import { statusLabelKey, statusTone, type Workflow } from '@/domain/workflows'

const props = defineProps<{ workflow: Workflow; status: string }>()

const label = computed(() => t(statusLabelKey(props.workflow, props.status), { status: props.status }))
const tone = computed(() => statusTone(props.workflow, props.status))
</script>

<template>
  <StatusBadge :label="label" :tone="tone" />
</template>
