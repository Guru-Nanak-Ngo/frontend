<script setup lang="ts">
/**
 * Staff booking: patient → department → doctor (or any) → slot → details.
 * The patient must already be registered (search first: right patient, right
 * record). `?patient=<ULID>` preselects one; the ULID is opaque, never a name.
 */
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { createAppointment, type BookingBody } from '@/api/appointments'
import { ApiError } from '@/api/client'
import { listDepartments, type Department } from '@/api/departments'
import { getPatient, listPatients, type Patient } from '@/api/patients'
import { listPractitioners, type Practitioner } from '@/api/scheduling'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import PatientBanner from '@/components/PatientBanner.vue'
import SlotPicker from '@/components/SlotPicker.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import { formatKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDate, formatTime } from '@/i18n/format'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const patient = ref<Patient | null>(null)
const search = ref('')
const results = ref<Patient[]>([])
const searching = ref(false)
const searchError = ref<unknown>(null)

const departments = ref<Department[]>([])
const practitioners = ref<Practitioner[]>([])
const setupError = ref<unknown>(null)

const form = reactive({
  department: '',
  practitioner: '',
  slot: null as string | null,
  visit_type: 'new' as NonNullable<BookingBody['visit_type']>,
  reason: '',
  staff_notes: '',
  walk_in: false,
})

const reloadKey = ref(0)
const saving = ref(false)
const saved = ref(false)
const submitError = ref<unknown>(null)
const slotTaken = ref(false)
const missing = ref<string[]>([])

const chosenPractitioner = computed(() => practitioners.value.find((p) => p.id === form.practitioner) ?? null)
const dirty = computed(() => !saved.value && Boolean(patient.value && (form.department || form.slot || form.reason)))
useUnsavedChangesGuard(() => dirty.value)

let searchTimer: ReturnType<typeof setTimeout> | undefined
let searchController: AbortController | null = null

async function runSearch(): Promise<void> {
  searchController?.abort()
  const term = search.value.trim()
  if (term.length < 2) {
    results.value = []
    return
  }
  const current = new AbortController()
  searchController = current
  searching.value = true
  searchError.value = null
  try {
    results.value = (await listPatients({ q: term, per_page: 8 }, current.signal)).data
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return
    searchError.value = err
  } finally {
    if (searchController === current) searching.value = false
  }
}

watch(search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(runSearch, 300)
})

function choosePatient(next: Patient | null): void {
  patient.value = next
  search.value = ''
  results.value = []
}

watch(
  () => form.department,
  async (slug) => {
    form.practitioner = ''
    practitioners.value = []
    if (!slug) return
    try {
      practitioners.value = await listPractitioners(slug)
    } catch (err) {
      setupError.value = err
    }
  },
)

async function submit(): Promise<void> {
  if (saving.value) return
  submitError.value = null
  slotTaken.value = false
  missing.value = [
    !patient.value ? 'patient' : null,
    !form.department ? 'department' : null,
    !form.slot ? 'slot' : null,
  ].filter((m): m is string => m !== null)
  if (missing.value.length || !patient.value || !form.slot) return

  saving.value = true
  try {
    const body: BookingBody = {
      patient_id: patient.value.id,
      start_at: form.slot,
      visit_type: form.visit_type,
      ...(form.practitioner ? { practitioner: form.practitioner } : { department: form.department }),
      ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
      ...(form.staff_notes.trim() ? { staff_notes: form.staff_notes.trim() } : {}),
      ...(form.walk_in ? { walk_in: true } : {}),
    }
    const appointment = await createAppointment(body)
    saved.value = true
    await router.replace({ name: 'appointment', params: { id: appointment.id } })
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'conflict') {
      slotTaken.value = true
      form.slot = null
      reloadKey.value++
    } else {
      submitError.value = err
    }
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  const preselected = typeof route.query.patient === 'string' ? route.query.patient : null
  try {
    const [deps, pre] = await Promise.all([listDepartments(), preselected ? getPatient(preselected) : Promise.resolve(null)])
    departments.value = deps
    if (pre) patient.value = pre
  } catch (err) {
    setupError.value = err
  }
})

onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  searchController?.abort()
})
</script>

<template>
  <section class="booking">
    <RouterLink class="back-link" :to="{ name: 'reception' }">{{ t('appointments.backToBoard') }}</RouterLink>
    <div class="page-head">
      <div>
        <h1 class="page-title">{{ t('booking.heading') }}</h1>
        <p class="page-intro">{{ t('booking.intro') }}</p>
      </div>
    </div>

    <ApiErrorMessage v-if="setupError" :error="setupError" />

    <form novalidate @submit.prevent="submit">
      <fieldset :class="{ missing: missing.includes('patient') }">
        <legend>1. {{ t('booking.steps.patient') }}</legend>
        <template v-if="patient">
          <PatientBanner :patient="patient" />
          <button type="button" class="secondary small" @click="choosePatient(null)">{{ t('booking.changePatient') }}</button>
        </template>
        <template v-else>
          <div class="field">
            <label for="booking-search">{{ t('patients.searchLabel') }}</label>
            <input
              id="booking-search"
              v-model="search"
              type="search"
              maxlength="100"
              autocomplete="off"
              aria-describedby="booking-search-hint"
            />
            <p id="booking-search-hint" class="hint">{{ t('patients.searchHint') }}</p>
          </div>
          <ApiErrorMessage v-if="searchError" :error="searchError" />
          <p v-else-if="searching" class="hint" role="status">{{ t('common.loading') }}</p>
          <ul v-if="results.length" class="results" role="list">
            <li v-for="item in results" :key="item.id">
              <button type="button" class="result" @click="choosePatient(item)">
                <strong>{{ item.full_name }}</strong>
                <span class="muted">
                  {{ item.patient_no }} · {{ item.date_of_birth ? formatDate(item.date_of_birth) : t('patients.banner.dobUnknown') }} ·
                  {{ formatKenyanPhone(item.phone) }}
                </span>
              </button>
            </li>
          </ul>
          <p v-else-if="search.trim().length >= 2 && !searching" class="hint">
            {{ t('booking.noPatient') }}
            <RouterLink v-if="auth.can('patients.create')" :to="{ name: 'patient-new' }">{{ t('patients.register') }}</RouterLink>
          </p>
          <p v-if="missing.includes('patient')" class="field-error">{{ t('booking.missing.patient') }}</p>
        </template>
      </fieldset>

      <fieldset :class="{ missing: missing.includes('department') || missing.includes('slot') }">
        <legend>2. {{ t('booking.steps.when') }}</legend>
        <div class="grid">
          <div class="field">
            <label for="booking-department">{{ t('appointments.fields.department') }} *</label>
            <select id="booking-department" v-model="form.department">
              <option value="">{{ t('booking.chooseDepartment') }}</option>
              <option v-for="dept in departments" :key="dept.slug" :value="dept.slug">{{ dept.name }}</option>
            </select>
            <p v-if="missing.includes('department')" class="field-error">{{ t('booking.missing.department') }}</p>
          </div>
          <div class="field">
            <label for="booking-practitioner">{{ t('appointments.fields.practitioner') }}</label>
            <select id="booking-practitioner" v-model="form.practitioner" :disabled="!form.department">
              <option value="">{{ t('booking.anyDoctor') }}</option>
              <option v-for="doc in practitioners" :key="doc.id" :value="doc.id">
                {{ doc.name }}<template v-if="doc.specialty"> · {{ doc.specialty }}</template>
              </option>
            </select>
            <p class="hint">{{ form.practitioner ? '' : t('booking.anyDoctorHint') }}</p>
          </div>
        </div>
        <div v-if="slotTaken" class="warning" role="alert">{{ t('booking.slotTaken') }}</div>
        <SlotPicker
          v-model="form.slot"
          :department="form.department || undefined"
          :practitioner="form.practitioner || undefined"
          :reload-key="reloadKey"
        />
        <p v-if="missing.includes('slot')" class="field-error">{{ t('booking.missing.slot') }}</p>
      </fieldset>

      <fieldset>
        <legend>3. {{ t('booking.steps.details') }}</legend>
        <div class="grid">
          <div class="field">
            <label for="booking-visit-type">{{ t('appointments.fields.visitType') }}</label>
            <select id="booking-visit-type" v-model="form.visit_type">
              <option value="new">{{ t('appointments.visitType.new') }}</option>
              <option value="follow_up">{{ t('appointments.visitType.follow_up') }}</option>
              <option value="review">{{ t('appointments.visitType.review') }}</option>
            </select>
          </div>
          <label class="checkbox walk-in">
            <input v-model="form.walk_in" type="checkbox" />
            {{ t('booking.walkIn') }}
          </label>
          <div class="field wide">
            <label for="booking-reason">{{ t('appointments.fields.reason') }}</label>
            <textarea id="booking-reason" v-model="form.reason" rows="2" maxlength="1000" aria-describedby="booking-reason-hint" />
            <p id="booking-reason-hint" class="hint">{{ t('booking.reasonHint') }}</p>
          </div>
          <div class="field wide">
            <label for="booking-notes">{{ t('appointments.fields.staffNotes') }}</label>
            <textarea id="booking-notes" v-model="form.staff_notes" rows="2" maxlength="5000" />
          </div>
        </div>
      </fieldset>

      <div v-if="patient && form.slot" class="summary" role="status">
        {{
          t('booking.summary', {
            name: patient.full_name,
            date: formatDate(form.slot.slice(0, 10)) ?? '',
            time: formatTime(form.slot) ?? '',
            doctor: chosenPractitioner?.name ?? t('booking.anyDoctor'),
          })
        }}
      </div>
      <ApiErrorMessage v-if="submitError" :error="submitError" />
      <div class="buttons">
        <button type="submit" :disabled="saving">{{ saving ? t('common.saving') : t('booking.submit') }}</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.booking {
  max-width: 60rem;
}

fieldset {
  margin: 0 0 var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}

fieldset.missing {
  border-color: var(--color-alert);
}

legend {
  padding: 0 var(--space-2);
  font-weight: 700;
  color: var(--color-brand-dark);
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr));
  gap: 0 var(--space-4);
}

.grid .wide {
  grid-column: 1 / -1;
}

.walk-in {
  align-self: center;
}

button.small {
  min-height: 2rem;
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}

.results {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.result {
  width: 100%;
  justify-content: flex-start;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
  padding: var(--space-2) var(--space-3);
  border-color: var(--color-border);
  background: var(--color-surface);
  color: var(--color-text);
  font-weight: 400;
  text-align: left;
}

.result:hover:not(:disabled) {
  border-color: var(--color-brand);
  background: var(--color-brand-tint);
  color: var(--color-text);
}

.muted {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
}

.summary {
  margin-bottom: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-left: 4px solid var(--color-brand);
  border-radius: var(--radius);
  background: var(--color-brand-tint);
  color: var(--color-brand-dark);
  font-weight: 600;
}
</style>
