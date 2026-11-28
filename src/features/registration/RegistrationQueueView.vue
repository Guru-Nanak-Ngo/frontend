<script setup lang="ts">
/** Reception's "to register" list: the day's appointments whose patient is still provisional. */
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import type { Appointment } from '@/api/appointments'
import { getRegistrationQueue } from '@/api/registration'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import AppointmentStatusBadge from '@/components/AppointmentStatusBadge.vue'
import { formatKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDate, formatTime, hospitalToday } from '@/i18n/format'

const date = ref(hospitalToday())
const items = ref<Appointment[]>([])
const loading = ref(true)
const error = ref<unknown>(null)

const isToday = computed(() => date.value === hospitalToday())

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    items.value = await getRegistrationQueue(date.value)
  } catch (err) {
    error.value = err
    items.value = []
  } finally {
    loading.value = false
  }
}

watch(date, load)
onMounted(load)
</script>

<template>
  <section>
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('registration.queueHeading') }}</h1>
        <p class="page-intro">{{ t('registration.queueIntro') }}</p>
      </div>
      <button type="button" class="secondary" :disabled="loading" @click="load">{{ t('reception.refresh') }}</button>
    </div>

    <form class="filters" @submit.prevent>
      <label>
        <span>{{ t('reception.date') }}</span>
        <input v-model="date" type="date" required />
      </label>
      <button v-if="!isToday" type="button" class="secondary today" @click="date = hospitalToday()">
        {{ t('reception.backToToday') }}
      </button>
    </form>

    <ApiErrorMessage v-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="!items.length" class="state-message" role="status">
      {{ isToday ? t('registration.queueEmptyToday') : t('registration.queueEmpty', { date: formatDate(date) ?? date }) }}
    </p>

    <div v-else class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ t('registration.columns.time') }}</th>
            <th scope="col">{{ t('patients.fields.name') }}</th>
            <th scope="col">{{ t('patients.fields.patientNo') }}</th>
            <th scope="col">{{ t('patients.fields.phone') }}</th>
            <th scope="col">{{ t('appointments.fields.practitioner') }}</th>
            <th scope="col">{{ t('patients.fields.source') }}</th>
            <th scope="col">{{ t('registration.columns.status') }}</th>
            <th scope="col"><span class="visually-hidden">{{ t('registration.columns.action') }}</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="appointment in items" :key="appointment.id">
            <td class="mono">{{ formatTime(appointment.start_at) }}</td>
            <td>{{ appointment.patient?.full_name }}</td>
            <td class="mono">{{ appointment.patient?.patient_no }}</td>
            <td class="mono">{{ formatKenyanPhone(appointment.patient?.phone) }}</td>
            <td>{{ appointment.practitioner?.name ?? appointment.department?.name }}</td>
            <td>{{ t(`appointments.channel.${appointment.channel}`) }}</td>
            <td><AppointmentStatusBadge :status="appointment.status" /></td>
            <td>
              <RouterLink
                v-if="appointment.patient"
                class="button small"
                :to="{ name: 'patient-register', params: { id: appointment.patient.id }, query: { appointment: appointment.id } }"
              >
                {{ t('registration.register') }}
              </RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.filters .today {
  align-self: flex-end;
}

.table-wrap table {
  min-width: 56rem;
}

.mono {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}
</style>
