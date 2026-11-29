<script setup lang="ts">
/**
 * Pick an open slot from GET /availability, one week at a time.
 * Slots are only what the backend says is open; the booking call still
 * re-checks (409 if someone took it meanwhile). Times are Nairobi time.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getAvailability, type Availability, type AvailabilityDay, type AvailabilityParams, type Slot } from '@/api/scheduling'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import { addDays } from '@/domain/appointments'
import { t } from '@/i18n'
import { formatDate, formatTime, hospitalToday } from '@/i18n/format'

const props = defineProps<{
  department?: string
  practitioner?: string
  /** Bump to force a reload, e.g. after a 409 "slot taken". */
  reloadKey?: number
  /** Where slots come from. Defaults to staff GET /availability; the public site passes its own. */
  loader?: (params: AvailabilityParams, signal?: AbortSignal) => Promise<Availability>
}>()

const model = defineModel<string | null>({ default: null })

const DAYS = 7
const today = hospitalToday()
const from = ref(today)
const days = ref<AvailabilityDay[]>([])
const loading = ref(false)
const error = ref<unknown>(null)

const canLoad = computed(() => Boolean(props.practitioner || props.department))
const to = computed(() => addDays(from.value, DAYS - 1))
const rangeLabel = computed(() => `${formatDate(from.value)} – ${formatDate(to.value)}`)
const slotCount = computed(() => days.value.reduce((n, d) => n + d.slots.length, 0))

let controller: AbortController | null = null

async function load(): Promise<void> {
  controller?.abort()
  if (!canLoad.value) {
    days.value = []
    return
  }
  const current = new AbortController()
  controller = current
  loading.value = true
  error.value = null
  try {
    const result = await (props.loader ?? getAvailability)(
      { practitioner: props.practitioner || undefined, department: props.department, date_from: from.value, date_to: to.value },
      current.signal,
    )
    days.value = result.days
    // Drop a selection that is no longer offered.
    if (model.value && !result.days.some((d) => d.slots.some((s) => s.start === model.value))) model.value = null
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    error.value = err
    days.value = []
  } finally {
    if (controller === current) loading.value = false
  }
}

watch(
  () => [props.department, props.practitioner],
  () => {
    model.value = null
    void load()
  },
)
watch(() => [from.value, props.reloadKey], load, { immediate: true })

function shift(weeks: number): void {
  const next = addDays(from.value, weeks * DAYS)
  from.value = next < today ? today : next
}

function slotLabel(slot: Slot): string {
  const time = formatTime(slot.start) ?? ''
  if (props.practitioner) return time
  return `${time} · ${t('slots.places', { n: slot.remaining })}`
}

function slotTitle(slot: Slot): string | undefined {
  return slot.practitioners?.map((p) => p.name).join(', ')
}

onBeforeUnmount(() => controller?.abort())
</script>

<template>
  <div class="slot-picker">
    <div class="week">
      <button type="button" class="secondary small" :disabled="loading || from <= today" @click="shift(-1)">
        ← {{ t('slots.previousWeek') }}
      </button>
      <span class="range" aria-live="polite">{{ rangeLabel }}</span>
      <button type="button" class="secondary small" :disabled="loading" @click="shift(1)">
        {{ t('slots.nextWeek') }} →
      </button>
    </div>

    <p v-if="!canLoad" class="hint">{{ t('slots.chooseFirst') }}</p>
    <ApiErrorMessage v-else-if="error" :error="error">
      <button type="button" @click="load">{{ t('common.retry') }}</button>
    </ApiErrorMessage>
    <p v-else-if="loading && !days.length" class="state-message" role="status">{{ t('common.loading') }}</p>
    <p v-else-if="!slotCount" class="state-message" role="status">{{ t('slots.none') }}</p>

    <div v-else class="days" :aria-busy="loading">
      <fieldset v-for="day in days" :key="day.date" class="day">
        <legend>{{ formatDate(day.date) }}</legend>
        <div class="slots">
          <button
            v-for="slot in day.slots"
            :key="slot.start"
            type="button"
            class="slot"
            :class="{ selected: model === slot.start }"
            :aria-pressed="model === slot.start"
            :title="slotTitle(slot)"
            @click="model = slot.start"
          >
            {{ slotLabel(slot) }}
          </button>
        </div>
      </fieldset>
    </div>
  </div>
</template>

<style scoped>
.week {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  margin-bottom: var(--space-3);
}

.range {
  font-weight: 700;
  color: var(--color-brand-dark);
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}

.days {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.days[aria-busy='true'] {
  opacity: 0.6;
}

.day {
  margin: 0;
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

.day legend {
  padding: 0 var(--space-1);
  font-weight: 700;
}

.slots {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.slot {
  min-height: 2.25rem;
  padding: 0 var(--space-3);
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.slot:hover:not(:disabled) {
  border-color: var(--color-brand);
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
}

.slot.selected,
.slot.selected:hover {
  border-color: var(--color-brand-dark);
  background: var(--color-brand);
  color: var(--color-brand-contrast);
}
</style>
