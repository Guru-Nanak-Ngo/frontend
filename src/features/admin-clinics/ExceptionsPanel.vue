<script setup lang="ts">
/**
 * Leave, blocked time and extra clinics for one doctor, or hospital-wide
 * closures (public holidays) when no doctor is given (`schedules.manage`).
 * Adding leave does NOT cancel booked appointments: staff are reminded to
 * reschedule them.
 */
import { onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { createException, deleteException, listExceptions, type ExceptionBody, type ScheduleException } from '@/api/scheduling'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { emptyExceptionForm, validateException, type ExceptionForm, type FieldErrors } from '@/domain/clinicSetup'
import { t } from '@/i18n'
import { formatDate, hospitalToday } from '@/i18n/format'

const props = defineProps<{ practitionerId?: string; canManage: boolean }>()

const today = hospitalToday()
const items = ref<ScheduleException[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const notice = ref<string | null>(null)
const adding = ref(false)
const form = ref<ExceptionForm>(emptyExceptionForm(today))
const errors = ref<FieldErrors<ExceptionForm>>({})
const serverErrors = ref<Record<string, string>>({})
const saveError = ref<unknown>(null)
const saving = ref(false)

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const list = await listExceptions({ practitioner: props.practitionerId, from: today })
    // Hospital-wide view: only the closures (the list also carries practitioners' own when filtered).
    items.value = props.practitionerId ? list : list.filter((e) => e.hospital_wide)
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

function errorFor(field: keyof ExceptionForm): string | null {
  const key = errors.value[field]
  return key ? t(`clinics.errors.${key}`) : (serverErrors.value[field] ?? null)
}

async function save(): Promise<void> {
  errors.value = validateException(form.value, today)
  serverErrors.value = {}
  saveError.value = null
  if (Object.keys(errors.value).length || saving.value) return
  const f = form.value
  const timed = f.type === 'extra_hours' || !f.all_day
  const body: ExceptionBody = {
    ...(props.practitionerId ? { practitioner_id: props.practitionerId } : {}),
    date: f.date,
    ...(f.date_to ? { date_to: f.date_to } : {}),
    type: f.type,
    ...(timed ? { start_time: f.start_time, end_time: f.end_time } : {}),
    ...(f.reason.trim() ? { reason: f.reason.trim() } : {}),
  }
  saving.value = true
  try {
    const created = await createException(body)
    notice.value = t('clinics.exceptions.added', { n: created.length })
    adding.value = false
    form.value = emptyExceptionForm(today)
    await load()
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'validation' && Object.keys(err.fieldErrors).length) {
      serverErrors.value = Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v[0] ?? '']))
    } else {
      saveError.value = err
    }
  } finally {
    saving.value = false
  }
}

async function remove(item: ScheduleException): Promise<void> {
  if (!window.confirm(t('clinics.exceptions.deleteConfirm', { date: formatDate(item.date) ?? item.date }))) return
  try {
    await deleteException(item.id)
    await load()
  } catch (err) {
    saveError.value = err
  }
}

function when(item: ScheduleException): string {
  return item.all_day ? t('clinics.exceptions.allDay') : `${item.start_time}–${item.end_time}`
}

onMounted(load)
</script>

<template>
  <section class="card" aria-labelledby="exc-title">
    <div class="panel-head">
      <h2 id="exc-title">{{ props.practitionerId ? t('clinics.exceptions.title') : t('clinics.exceptions.closuresTitle') }}</h2>
      <button v-if="props.canManage && !adding" type="button" @click="adding = true; notice = null">
        {{ props.practitionerId ? t('clinics.exceptions.add') : t('clinics.exceptions.addClosure') }}
      </button>
    </div>
    <p class="hint">{{ t('clinics.exceptions.noCancel') }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <ApiErrorMessage v-if="saveError && !adding" :error="saveError" />

    <form v-if="adding" class="edit" novalidate @submit.prevent="save">
      <div class="grid">
        <div class="field">
          <label for="exc-type">{{ t('clinics.exceptions.type') }}</label>
          <select id="exc-type" v-model="form.type">
            <option value="unavailable">{{ t('clinics.exceptions.types.unavailable') }}</option>
            <option v-if="props.practitionerId" value="extra_hours">{{ t('clinics.exceptions.types.extra_hours') }}</option>
          </select>
        </div>
        <div class="field">
          <label for="exc-date">{{ t('clinics.exceptions.date') }}</label>
          <input id="exc-date" v-model="form.date" type="date" :min="today" :aria-invalid="Boolean(errorFor('date'))" />
          <p v-if="errorFor('date')" class="field-error">{{ errorFor('date') }}</p>
        </div>
        <div class="field">
          <label for="exc-to">{{ t('clinics.exceptions.dateTo') }}</label>
          <input id="exc-to" v-model="form.date_to" type="date" :min="form.date" :aria-invalid="Boolean(errorFor('date_to'))" />
          <p v-if="errorFor('date_to')" class="field-error">{{ errorFor('date_to') }}</p>
        </div>
      </div>
      <label v-if="form.type === 'unavailable'" class="checkbox">
        <input v-model="form.all_day" type="checkbox" /> <span>{{ t('clinics.exceptions.allDay') }}</span>
      </label>
      <div v-if="form.type === 'extra_hours' || !form.all_day" class="grid">
        <div class="field">
          <label for="exc-start">{{ t('clinics.hours.start') }}</label>
          <input id="exc-start" v-model="form.start_time" type="time" :aria-invalid="Boolean(errorFor('start_time'))" />
          <p v-if="errorFor('start_time')" class="field-error">{{ errorFor('start_time') }}</p>
        </div>
        <div class="field">
          <label for="exc-end">{{ t('clinics.hours.end') }}</label>
          <input id="exc-end" v-model="form.end_time" type="time" :aria-invalid="Boolean(errorFor('end_time'))" />
          <p v-if="errorFor('end_time')" class="field-error">{{ errorFor('end_time') }}</p>
        </div>
      </div>
      <div class="field">
        <label for="exc-reason">{{ t('clinics.exceptions.reason') }}</label>
        <input id="exc-reason" v-model="form.reason" maxlength="255" :placeholder="props.practitionerId ? t('clinics.exceptions.reasonDoctor') : t('clinics.exceptions.reasonHospital')" />
      </div>
      <ApiErrorMessage v-if="saveError" :error="saveError" />
      <div class="buttons">
        <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('clinics.save') }}</button>
        <button type="button" class="secondary" :disabled="saving" @click="adding = false">{{ t('common.cancel') }}</button>
      </div>
    </form>

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="!items.length" class="hint">{{ t('clinics.exceptions.none') }}</p>
    <ul v-else class="items" role="list">
      <li v-for="item in items" :key="item.id">
        <strong>{{ formatDate(item.date) }}</strong> · {{ when(item) }}
        <StatusBadge :label="t(`clinics.exceptions.types.${item.type}`)" :tone="item.type === 'extra_hours' ? 'success' : 'warning'" />
        <StatusBadge v-if="item.hospital_wide && props.practitionerId" :label="t('clinics.exceptions.hospitalWide')" />
        <span v-if="item.reason" class="muted"> · {{ item.reason }}</span>
        <button v-if="props.canManage && (!item.hospital_wide || !props.practitionerId)" type="button" class="secondary small" @click="remove(item)">
          {{ t('clinics.delete') }}
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.panel-head h2 {
  margin: 0;
  font-size: var(--font-size-lg);
}

.edit {
  margin: var(--space-3) 0;
  padding: var(--space-3) 0;
  border-top: 1px dashed var(--color-border);
  border-bottom: 1px dashed var(--color-border);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 0 var(--space-3);
}

.items {
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}

.items li {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--color-border);
}

button.small {
  min-height: 2rem;
  margin-left: auto;
  padding: 0 var(--space-2);
  font-size: var(--font-size-sm);
}
</style>
