<script setup lang="ts">
/**
 * A doctor's weekly working windows (Monday first). Add, edit, pause or remove
 * a window. Overlaps on the same day are refused by the backend (422 on
 * start_time). Removing a window doesn't touch booked appointments.
 */
import { computed, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { createSchedule, deleteSchedule, listSchedules, updateSchedule, type WeeklyWindow, type WindowBody } from '@/api/scheduling'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import StatusBadge from '@/components/StatusBadge.vue'
import { WEEKDAYS, emptyWindowForm, validateWindow, type FieldErrors, type WindowForm } from '@/domain/clinicSetup'
import { t } from '@/i18n'
import { formatDate } from '@/i18n/format'

const props = defineProps<{ practitionerId: string; canManage: boolean }>()

const windows = ref<WeeklyWindow[]>([])
const loading = ref(true)
const error = ref<unknown>(null)
const notice = ref<string | null>(null)
const editing = ref<WeeklyWindow | 'new' | null>(null)
const form = ref<WindowForm>(emptyWindowForm())
const errors = ref<FieldErrors<WindowForm>>({})
const serverErrors = ref<Record<string, string>>({})
const saveError = ref<unknown>(null)
const saving = ref(false)

const byDay = computed(() =>
  WEEKDAYS.map((day) => ({
    day,
    windows: windows.value.filter((w) => w.day_of_week === day).sort((a, b) => a.start_time.localeCompare(b.start_time)),
  })),
)

async function load(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    windows.value = await listSchedules(props.practitionerId)
  } catch (err) {
    error.value = err
  } finally {
    loading.value = false
  }
}

function open(target: WeeklyWindow | 'new', day = 1): void {
  editing.value = target
  notice.value = null
  errors.value = {}
  serverErrors.value = {}
  saveError.value = null
  form.value =
    target === 'new'
      ? emptyWindowForm(day)
      : {
          day_of_week: target.day_of_week,
          start_time: target.start_time,
          end_time: target.end_time,
          slot_minutes: target.slot_minutes === null ? '' : String(target.slot_minutes),
          capacity_per_slot: String(target.capacity_per_slot),
          effective_from: target.effective_from ?? '',
          effective_until: target.effective_until ?? '',
          is_active: target.is_active,
        }
}

function body(): WindowBody {
  const f = form.value
  return {
    day_of_week: f.day_of_week,
    start_time: f.start_time,
    end_time: f.end_time,
    ...(f.slot_minutes.trim() ? { slot_minutes: Number(f.slot_minutes) } : {}),
    capacity_per_slot: Number(f.capacity_per_slot),
    effective_from: f.effective_from || null,
    effective_until: f.effective_until || null,
    is_active: f.is_active,
  }
}

function errorFor(field: keyof WindowForm): string | null {
  const key = errors.value[field]
  return key ? t(`clinics.errors.${key}`) : (serverErrors.value[field] ?? null)
}

async function save(): Promise<void> {
  errors.value = validateWindow(form.value)
  serverErrors.value = {}
  saveError.value = null
  if (Object.keys(errors.value).length || saving.value) return
  saving.value = true
  try {
    if (editing.value === 'new') await createSchedule(props.practitionerId, body())
    else await updateSchedule((editing.value as WeeklyWindow).id, body())
    notice.value = t('clinics.saved')
    editing.value = null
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

async function remove(w: WeeklyWindow): Promise<void> {
  if (!window.confirm(t('clinics.hours.deleteConfirm'))) return
  try {
    await deleteSchedule(w.id)
    notice.value = t('clinics.hours.deleted')
    await load()
  } catch (err) {
    saveError.value = err
  }
}

onMounted(load)
</script>

<template>
  <section class="card" aria-labelledby="hours-title">
    <h2 id="hours-title">{{ t('clinics.hours.title') }}</h2>
    <p class="hint">{{ t('clinics.hours.hint') }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <ApiErrorMessage v-if="saveError && !editing" :error="saveError" />

    <p v-if="loading" class="state-message" role="status">{{ t('common.loading') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <table v-else class="week">
      <tbody>
        <tr v-for="row in byDay" :key="row.day">
          <th scope="row">{{ t(`clinics.days.${row.day}`) }}</th>
          <td>
            <span v-if="!row.windows.length" class="muted">{{ t('clinics.hours.off') }}</span>
            <span v-for="w in row.windows" :key="w.id" class="window" :class="{ paused: !w.is_active }">
              {{ w.start_time }}–{{ w.end_time }}
              <span class="muted small">
                · {{ w.slot_minutes ? t('clinics.minutes', { n: w.slot_minutes }) : t('clinics.hours.defaultSlot') }}
                <template v-if="w.capacity_per_slot > 1"> · {{ t('clinics.hours.perSlot', { n: w.capacity_per_slot }) }}</template>
                <template v-if="w.effective_from || w.effective_until">
                  · {{ t('clinics.hours.effective', { from: formatDate(w.effective_from) ?? '…', until: formatDate(w.effective_until) ?? '…' }) }}
                </template>
              </span>
              <StatusBadge v-if="!w.is_active" :label="t('clinics.hours.paused')" />
              <template v-if="props.canManage">
                <button type="button" class="secondary small" @click="open(w)">{{ t('clinics.edit') }}</button>
                <button type="button" class="secondary small" @click="remove(w)">{{ t('clinics.delete') }}</button>
              </template>
            </span>
          </td>
          <td v-if="props.canManage" class="add-cell">
            <button type="button" class="secondary small" @click="open('new', row.day)">{{ t('clinics.hours.add') }}</button>
          </td>
        </tr>
      </tbody>
    </table>

    <form v-if="editing" class="edit" novalidate @submit.prevent="save">
      <h3>{{ editing === 'new' ? t('clinics.hours.addTitle', { day: t(`clinics.days.${form.day_of_week}`) }) : t('clinics.hours.editTitle') }}</h3>
      <div class="grid">
        <div class="field">
          <label for="win-day">{{ t('clinics.hours.day') }}</label>
          <select id="win-day" v-model.number="form.day_of_week">
            <option v-for="d in WEEKDAYS" :key="d" :value="d">{{ t(`clinics.days.${d}`) }}</option>
          </select>
        </div>
        <div class="field">
          <label for="win-start">{{ t('clinics.hours.start') }}</label>
          <input id="win-start" v-model="form.start_time" type="time" :aria-invalid="Boolean(errorFor('start_time'))" />
          <p v-if="errorFor('start_time')" class="field-error">{{ errorFor('start_time') }}</p>
        </div>
        <div class="field">
          <label for="win-end">{{ t('clinics.hours.end') }}</label>
          <input id="win-end" v-model="form.end_time" type="time" :aria-invalid="Boolean(errorFor('end_time'))" />
          <p v-if="errorFor('end_time')" class="field-error">{{ errorFor('end_time') }}</p>
        </div>
        <div class="field">
          <label for="win-slot">{{ t('clinics.hours.slotMinutes') }}</label>
          <input id="win-slot" v-model="form.slot_minutes" inputmode="numeric" :placeholder="t('clinics.hours.defaultSlot')" :aria-invalid="Boolean(errorFor('slot_minutes'))" />
          <p v-if="errorFor('slot_minutes')" class="field-error">{{ errorFor('slot_minutes') }}</p>
        </div>
        <div class="field">
          <label for="win-cap">{{ t('clinics.hours.capacity') }}</label>
          <input id="win-cap" v-model="form.capacity_per_slot" inputmode="numeric" :aria-invalid="Boolean(errorFor('capacity_per_slot'))" />
          <p v-if="errorFor('capacity_per_slot')" class="field-error">{{ errorFor('capacity_per_slot') }}</p>
        </div>
        <div class="field">
          <label for="win-from">{{ t('clinics.hours.from') }}</label>
          <input id="win-from" v-model="form.effective_from" type="date" />
        </div>
        <div class="field">
          <label for="win-until">{{ t('clinics.hours.until') }}</label>
          <input id="win-until" v-model="form.effective_until" type="date" :aria-invalid="Boolean(errorFor('effective_until'))" />
          <p v-if="errorFor('effective_until')" class="field-error">{{ errorFor('effective_until') }}</p>
        </div>
      </div>
      <label class="checkbox"><input v-model="form.is_active" type="checkbox" /> <span>{{ t('clinics.hours.activeLabel') }}</span></label>
      <ApiErrorMessage v-if="saveError" :error="saveError" />
      <div class="buttons">
        <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('clinics.save') }}</button>
        <button type="button" class="secondary" :disabled="saving" @click="editing = null">{{ t('common.cancel') }}</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.card h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.week {
  width: 100%;
  border-collapse: collapse;
}

.week th,
.week td {
  padding: var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: top;
}

.week th {
  width: 8rem;
}

.window {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  margin: 0 var(--space-3) var(--space-1) 0;
  font-weight: 650;
}

.window.paused {
  color: var(--color-text-muted);
}

.add-cell {
  text-align: right;
  width: 1%;
  white-space: nowrap;
}

.small {
  font-size: var(--font-size-sm);
  font-weight: 400;
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-2);
}

.edit {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px dashed var(--color-border);
}

.edit h3 {
  margin-top: 0;
  font-size: var(--font-size-base);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  gap: 0 var(--space-3);
}
</style>
