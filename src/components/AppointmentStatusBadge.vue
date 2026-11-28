<script setup lang="ts">
/** Appointment status: our translation when we have one, otherwise the backend's label. */
import { computed } from 'vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { appointmentTone } from '@/domain/appointments'
import { t } from '@/i18n'

const props = defineProps<{ status: { value: string; label: string } }>()

const label = computed(() => {
  const key = `appointments.status.${props.status.value}`
  const text = t(key)
  return text === key ? props.status.label : text
})
</script>

<template>
  <StatusBadge :label="label" :tone="appointmentTone(status.value)" />
</template>
