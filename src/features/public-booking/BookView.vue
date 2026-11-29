<script setup lang="ts">
/**
 * Public booking wizard: clinic → time → your details → confirm, then the
 * confirmation with the booking reference (backend docs/public-booking.md).
 * The server re-checks everything; a taken slot (409) sends the patient back
 * to choose another time.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { ApiError } from '@/api/client'
import {
  createBooking,
  getFeeQuote,
  getPublicAvailability,
  listPublicDepartments,
  listPublicPractitioners,
  type FeeQuote,
  type NewBooking,
  type PublicDepartment,
  type PublicPractitioner,
} from '@/api/publicBooking'
import SlotPicker from '@/components/SlotPicker.vue'
import { useUnsavedChangesGuard } from '@/composables/useUnsavedChangesGuard'
import { formatKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDateTime, hospitalToday } from '@/i18n/format'
import { usePublicBookingStore } from '@/stores/publicBooking'
import BookingSteps from './BookingSteps.vue'
import BookingSummary from './BookingSummary.vue'
import DetailsFields from './DetailsFields.vue'
import PaymentPanel from './PaymentPanel.vue'
import { DETAILS_FIELDS, emptyDetails, validateDetails, type DetailsErrors, type DetailsField } from './bookingRules'
import { formatMoney, publicErrorText } from './publicText'

const STEPS = ['clinic', 'time', 'details', 'review'] as const

const booking = usePublicBookingStore()

const step = ref(0)
const done = ref(false)
const heading = ref<HTMLElement | null>(null)

const departments = ref<PublicDepartment[]>([])
const departmentsLoading = ref(true)
const departmentsError = ref<unknown>(null)

const department = ref('')
const practitioners = ref<PublicPractitioner[]>([])
const practitionersLoading = ref(false)
const practitioner = ref('')
const visitType = ref('new')

const startAt = ref<string | null>(null)
const reloadKey = ref(0)
const timeMessage = ref<string | null>(null)
const quote = ref<FeeQuote | null>(null)

const details = ref(emptyDetails())
const website = ref('')
const detailsErrors = ref<DetailsErrors>({})
const serverErrors = ref<Partial<Record<DetailsField, string>>>({})

const stepError = ref<string | null>(null)
const submitting = ref(false)
const submitError = ref<string | null>(null)

const config = computed(() => booking.config)
const isClosedError = (err: unknown) => err instanceof ApiError && err.status === 503
const closed = computed(() => config.value?.booking.enabled === false || isClosedError(departmentsError.value))
const loadError = computed(() =>
  closed.value ? null : (booking.configError ?? departmentsError.value ?? null),
)
const visitTypes = computed(() => config.value?.visit_types ?? [])
const departmentName = computed(() => departments.value.find((d) => d.slug === department.value)?.name ?? '')
const practitionerName = computed(
  () => practitioners.value.find((p) => p.id === practitioner.value)?.name ?? t('publicBooking.clinic.anyDoctor'),
)
const visitTypeLabel = computed(() => visitTypes.value.find((v) => v.value === visitType.value)?.label ?? visitType.value)
const feeText = computed(() =>
  quote.value?.required ? t('publicBooking.time.fee', { amount: formatMoney(quote.value.amount, quote.value.currency) }) : null,
)
const hospitalPhone = computed(() => config.value?.hospital.phone ?? null)
const dirty = computed(() => !done.value && (Boolean(department.value) || Boolean(details.value.first_name)))

useUnsavedChangesGuard(() => dirty.value)

async function loadDepartments(): Promise<void> {
  departmentsLoading.value = true
  departmentsError.value = null
  try {
    departments.value = await listPublicDepartments()
  } catch (err) {
    departmentsError.value = err
  } finally {
    departmentsLoading.value = false
  }
}

async function loadPractitioners(slug: string): Promise<void> {
  practitioners.value = []
  if (!slug) return
  practitionersLoading.value = true
  try {
    const list = await listPublicPractitioners(slug)
    if (department.value === slug) practitioners.value = list
  } catch {
    // Doctor choice is optional: "any available doctor" still works.
  } finally {
    practitionersLoading.value = false
  }
}

async function loadQuote(): Promise<void> {
  quote.value = null
  if (!config.value?.payments.fees_enabled || !department.value) return
  try {
    quote.value = await getFeeQuote(department.value, practitioner.value || undefined, visitType.value)
  } catch {
    // The price is shown again by the server after booking; don't block on it.
  }
}

async function retryLoad(): Promise<void> {
  await Promise.all([booking.loadConfig(true), loadDepartments()])
}

watch(department, (slug) => {
  practitioner.value = ''
  startAt.value = null
  void loadPractitioners(slug)
})
watch([department, practitioner, visitType, () => config.value?.payments.fees_enabled], () => void loadQuote())

onMounted(() => {
  void booking.loadConfig()
  void loadDepartments()
})

async function focusHeading(): Promise<void> {
  await nextTick()
  heading.value?.focus()
}

function goTo(index: number): void {
  step.value = index
  stepError.value = null
  void focusHeading()
}

function next(): void {
  stepError.value = null
  if (step.value === 0 && !department.value) {
    stepError.value = t('publicBooking.errors.department')
    return
  }
  if (step.value === 1 && !startAt.value) {
    stepError.value = t('publicBooking.errors.slot')
    return
  }
  if (step.value === 2) {
    serverErrors.value = {}
    detailsErrors.value = validateDetails(details.value, hospitalToday())
    if (Object.keys(detailsErrors.value).length) {
      stepError.value = t('publicBooking.errors.fix')
      return
    }
  }
  goTo(step.value + 1)
}

function payload(): NewBooking {
  const d = details.value
  const optional = (value: string) => (value.trim() ? value.trim() : undefined)
  return {
    first_name: d.first_name.trim(),
    last_name: d.last_name.trim(),
    other_names: optional(d.other_names),
    gender: d.gender || undefined,
    date_of_birth: d.date_of_birth,
    phone: d.phone.trim(),
    email: optional(d.email),
    department: department.value,
    practitioner: practitioner.value || undefined,
    start_at: startAt.value as string,
    visit_type: visitType.value,
    reason: optional(d.reason),
    consent: d.consent,
    website: website.value,
  }
}

function firstMessage(messages: string[] | undefined): string | undefined {
  return messages?.[0]
}

function handleValidation(err: ApiError): void {
  const fields = err.fieldErrors
  const forDetails: Partial<Record<DetailsField, string>> = {}
  for (const field of DETAILS_FIELDS) {
    const message = firstMessage(fields[field])
    if (message) forDetails[field] = message
  }
  if (Object.keys(forDetails).length) {
    serverErrors.value = forDetails
    goTo(2)
    stepError.value = t('publicBooking.errors.fix')
    return
  }
  if (fields.start_at) {
    timeMessage.value = firstMessage(fields.start_at) ?? null
    startAt.value = null
    reloadKey.value++
    goTo(1)
    return
  }
  if (fields.department || fields.practitioner) {
    goTo(0)
    stepError.value = firstMessage(fields.department ?? fields.practitioner) ?? null
    return
  }
  submitError.value = publicErrorText(err)
}

async function submit(): Promise<void> {
  if (submitting.value || !startAt.value) return
  submitting.value = true
  submitError.value = null
  try {
    const session = await createBooking(payload())
    booking.setSession(session)
    done.value = true
    void focusHeading()
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'conflict') {
      timeMessage.value = err.serverMessage ?? t('publicBooking.time.taken')
      startAt.value = null
      reloadKey.value++
      goTo(1)
    } else if (err instanceof ApiError && err.kind === 'validation') {
      handleValidation(err)
    } else {
      submitError.value = publicErrorText(err)
    }
  } finally {
    submitting.value = false
  }
}

function bookAnother(): void {
  booking.clear()
  details.value = emptyDetails()
  website.value = ''
  department.value = ''
  visitType.value = 'new'
  startAt.value = null
  timeMessage.value = null
  submitError.value = null
  done.value = false
  goTo(0)
}

watch(startAt, (value) => {
  if (value) timeMessage.value = null
})
</script>

<template>
  <section class="public-book">
    <!-- Confirmation -->
    <template v-if="done && booking.appointment">
      <h1 ref="heading" class="page-title" tabindex="-1">{{ t('publicBooking.confirmation.heading') }}</h1>
      <div class="reference-card card">
        <p class="reference-label">{{ t('publicBooking.confirmation.referenceLabel') }}</p>
        <p class="reference" data-test="reference">{{ booking.appointment.reference }}</p>
        <p class="keep">{{ t('publicBooking.confirmation.keep') }}</p>
      </div>
      <PaymentPanel v-if="booking.appointment.status.value === 'pending_payment'" @book-again="bookAnother" />
      <div class="card">
        <BookingSummary :appointment="booking.appointment" />
      </div>
      <div class="buttons">
        <RouterLink class="button" :to="{ name: 'public-manage' }">{{ t('publicBooking.confirmation.manage') }}</RouterLink>
        <button type="button" class="secondary" @click="bookAnother">{{ t('publicBooking.confirmation.another') }}</button>
      </div>
    </template>

    <template v-else>
      <h1 ref="heading" class="page-title" tabindex="-1">{{ t('publicBooking.book.heading') }}</h1>
      <p class="page-intro">{{ t('publicBooking.book.intro') }}</p>

      <!-- Booking switched off by the hospital -->
      <div v-if="closed" class="card closed" role="status">
        <h2>{{ t('publicBooking.closed.heading') }}</h2>
        <p>
          {{
            hospitalPhone
              ? t('publicBooking.closed.call', { phone: hospitalPhone })
              : t('publicBooking.closed.callHospital')
          }}
        </p>
      </div>

      <div v-else-if="loadError" class="api-error" role="alert">
        <p>{{ publicErrorText(loadError) }}</p>
        <button type="button" @click="retryLoad">{{ t('common.retry') }}</button>
      </div>

      <p v-else-if="departmentsLoading" class="state-message" role="status">{{ t('publicBooking.book.loading') }}</p>

      <p v-else-if="!departments.length" class="state-message" role="status">{{ t('publicBooking.clinic.none') }}</p>

      <form v-else class="card wizard" novalidate @submit.prevent="step === STEPS.length - 1 ? submit() : next()">
        <BookingSteps :steps="STEPS" :current="step" />

        <!-- 1. Clinic -->
        <div v-if="step === 0">
          <div class="field">
            <label for="pb-department">{{ t('publicBooking.clinic.department') }}</label>
            <select id="pb-department" v-model="department" required :aria-invalid="Boolean(stepError) && !department">
              <option value="" disabled>{{ t('publicBooking.clinic.choose') }}</option>
              <option v-for="d in departments" :key="d.slug" :value="d.slug">{{ d.name }}</option>
            </select>
            <p v-if="departments.find((d) => d.slug === department)?.description" class="hint">
              {{ departments.find((d) => d.slug === department)?.description }}
            </p>
          </div>
          <div v-if="department" class="field">
            <label for="pb-practitioner">{{ t('publicBooking.clinic.doctor') }}</label>
            <select id="pb-practitioner" v-model="practitioner" :disabled="practitionersLoading">
              <option value="">{{ t('publicBooking.clinic.anyDoctor') }}</option>
              <option v-for="p in practitioners" :key="p.id" :value="p.id">
                {{ p.name }}{{ p.specialty ? ` · ${p.specialty}` : '' }}
              </option>
            </select>
            <p v-if="practitionersLoading" class="hint" role="status">{{ t('publicBooking.clinic.loadingDoctors') }}</p>
          </div>
          <div v-if="visitTypes.length" class="field">
            <label for="pb-visit-type">{{ t('publicBooking.clinic.visitType') }}</label>
            <select id="pb-visit-type" v-model="visitType">
              <option v-for="v in visitTypes" :key="v.value" :value="v.value">{{ v.label }}</option>
            </select>
          </div>
        </div>

        <!-- 2. Time -->
        <div v-else-if="step === 1">
          <h2 class="step-title">{{ t('publicBooking.time.heading') }}</h2>
          <p v-if="timeMessage" class="warning" role="alert">{{ timeMessage }}</p>
          <SlotPicker
            v-model="startAt"
            :department="department"
            :practitioner="practitioner || undefined"
            :reload-key="reloadKey"
            :loader="getPublicAvailability"
          />
          <p v-if="startAt" class="selected" role="status">
            {{ t('publicBooking.time.selected', { when: formatDateTime(startAt) ?? '' }) }}
          </p>
          <p v-if="feeText" class="info">{{ feeText }}</p>
        </div>

        <!-- 3. Details -->
        <div v-else-if="step === 2">
          <h2 class="step-title">{{ t('publicBooking.details.heading') }}</h2>
          <DetailsFields v-model="details" v-model:website="website" :errors="detailsErrors" :server-errors="serverErrors" />
        </div>

        <!-- 4. Review -->
        <div v-else>
          <h2 class="step-title">{{ t('publicBooking.review.heading') }}</h2>
          <dl class="review">
            <div>
              <dt>{{ t('publicBooking.review.patient') }}</dt>
              <dd>{{ [details.first_name, details.other_names, details.last_name].filter(Boolean).join(' ') }}</dd>
            </div>
            <div>
              <dt>{{ t('publicBooking.review.phone') }}</dt>
              <dd>{{ formatKenyanPhone(details.phone) }}</dd>
            </div>
            <div>
              <dt>{{ t('publicBooking.review.clinic') }}</dt>
              <dd>{{ departmentName }}</dd>
            </div>
            <div>
              <dt>{{ t('publicBooking.review.doctor') }}</dt>
              <dd>{{ practitionerName }}</dd>
            </div>
            <div>
              <dt>{{ t('publicBooking.review.when') }}</dt>
              <dd>{{ formatDateTime(startAt) }}</dd>
            </div>
            <div>
              <dt>{{ t('publicBooking.review.visitType') }}</dt>
              <dd>{{ visitTypeLabel }}</dd>
            </div>
            <div v-if="quote?.required">
              <dt>{{ t('publicBooking.review.fee') }}</dt>
              <dd>{{ formatMoney(quote.amount, quote.currency) }}</dd>
            </div>
          </dl>
          <p v-if="quote?.required && config?.payments.payment_timing === 'at_booking'" class="info">
            {{ t('publicBooking.review.paymentNote') }}
          </p>
          <p v-if="config?.booking.requires_approval" class="info">{{ t('publicBooking.review.approvalNote') }}</p>
          <div v-if="submitError" class="api-error" role="alert">
            <p>{{ submitError }}</p>
          </div>
        </div>

        <p v-if="stepError" class="field-error step-error" role="alert">{{ stepError }}</p>

        <div class="buttons nav">
          <button v-if="step > 0" type="button" class="secondary" :disabled="submitting" @click="goTo(step - 1)">
            {{ t('publicBooking.book.back') }}
          </button>
          <button v-if="step < STEPS.length - 1" type="submit">{{ t('publicBooking.book.next') }}</button>
          <button v-else type="submit" :disabled="submitting">
            {{ submitting ? t('publicBooking.book.submitting') : t('publicBooking.book.submit') }}
          </button>
        </div>
      </form>
    </template>
  </section>
</template>

<style scoped>
.public-book {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.page-title:focus {
  outline: none;
}

.wizard button,
.buttons .button {
  min-height: var(--touch-target-min);
}

.step-title {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.step-error {
  margin-top: var(--space-3);
}

.nav {
  justify-content: space-between;
  margin-top: var(--space-4);
}

.nav button[type='submit'] {
  margin-left: auto;
}

.selected {
  margin: var(--space-3) 0 0;
  font-weight: 700;
  color: var(--color-brand-dark);
}

.review {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: var(--space-3);
  margin: 0 0 var(--space-3);
}

.review dt {
  color: var(--color-text-muted);
  font-size: var(--font-size-sm);
  font-weight: 650;
}

.review dd {
  margin: 0;
  font-weight: 600;
}

.closed h2 {
  margin-top: 0;
}

.reference-card {
  text-align: center;
}

.reference-label {
  margin: 0;
  color: var(--color-text-muted);
  font-weight: 650;
}

.reference {
  margin: var(--space-2) 0;
  color: var(--color-brand-dark);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: var(--font-size-2xl);
  font-weight: 800;
  letter-spacing: 0.08em;
}

.keep {
  margin: 0;
}
</style>
