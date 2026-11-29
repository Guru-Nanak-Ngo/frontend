<script setup lang="ts">
/**
 * "Manage my booking": look up with reference + phone, then view, cancel,
 * reschedule or pay. The manage token lives in memory only and lasts 30 minutes;
 * a 401 means look the booking up again. Nothing goes into the page URL.
 */
import { computed, nextTick, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ApiError } from '@/api/client'
import {
  cancelBooking,
  getBooking,
  getPublicAvailability,
  listPublicDepartments,
  lookupBooking,
  rescheduleBooking,
} from '@/api/publicBooking'
import SlotPicker from '@/components/SlotPicker.vue'
import { isKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatDateTime } from '@/i18n/format'
import { usePublicBookingStore } from '@/stores/publicBooking'
import BookingSummary from './BookingSummary.vue'
import PaymentPanel from './PaymentPanel.vue'
import { publicErrorText } from './publicText'

const booking = usePublicBookingStore()

const reference = ref('')
const phone = ref('')
const lookupErrors = ref<{ reference?: string; phone?: string }>({})
const lookupError = ref<string | null>(null)
const finding = ref(false)
const sessionExpired = ref(false)

const notice = ref<string | null>(null)
const actionError = ref<string | null>(null)
const busy = ref(false)
const confirmingCancel = ref(false)
const cancelReason = ref('')
const rescheduling = ref(false)
const newStart = ref<string | null>(null)
const reloadKey = ref(0)
const heading = ref<HTMLElement | null>(null)

const appointment = computed(() => (booking.manageToken ? booking.appointment : null))
const departmentSlug = ref<string | null>(null)

async function focusHeading(): Promise<void> {
  await nextTick()
  heading.value?.focus()
}

/** Any 401 from a token call: the token expired, so start again from lookup. */
function handleActionError(err: unknown): void {
  if (err instanceof ApiError && err.kind === 'unauthorized') {
    booking.clear()
    sessionExpired.value = true
    resetActions()
    void focusHeading()
    return
  }
  actionError.value = publicErrorText(err)
}

function resetActions(): void {
  confirmingCancel.value = false
  cancelReason.value = ''
  rescheduling.value = false
  newStart.value = null
  actionError.value = null
}

async function find(): Promise<void> {
  if (finding.value) return
  lookupError.value = null
  sessionExpired.value = false
  const errors: { reference?: string; phone?: string } = {}
  if (!reference.value.trim()) errors.reference = t('publicBooking.errors.required')
  if (!phone.value.trim()) errors.phone = t('publicBooking.errors.required')
  else if (!isKenyanPhone(phone.value)) errors.phone = t('publicBooking.errors.phone')
  lookupErrors.value = errors
  if (Object.keys(errors).length) return

  finding.value = true
  try {
    const session = await lookupBooking(reference.value.trim(), phone.value.trim())
    booking.setSession(session)
    // The lookup form holds a phone number: clear it once it has been used.
    reference.value = ''
    phone.value = ''
    notice.value = null
    resetActions()
    void focusHeading()
  } catch (err) {
    lookupError.value =
      err instanceof ApiError && err.kind === 'not_found' ? t('publicBooking.manage.notFound') : publicErrorText(err)
  } finally {
    finding.value = false
  }
}

async function refresh(): Promise<void> {
  const current = appointment.value
  if (!current || !booking.manageToken || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    booking.updateAppointment(await getBooking(current.reference, booking.manageToken))
  } catch (err) {
    handleActionError(err)
  } finally {
    busy.value = false
  }
}

async function confirmCancel(): Promise<void> {
  const current = appointment.value
  if (!current || !booking.manageToken || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    booking.updateAppointment(await cancelBooking(current.reference, booking.manageToken, cancelReason.value.trim() || undefined))
    notice.value = t('publicBooking.manage.cancelled')
    confirmingCancel.value = false
    cancelReason.value = ''
  } catch (err) {
    handleActionError(err)
  } finally {
    busy.value = false
  }
}

/**
 * Reschedule needs the department slug for availability, but the public booking
 * only carries the department name, so the slug is matched by name against the
 * public department list (team request: add `department_slug` to the public booking).
 */
async function startReschedule(): Promise<void> {
  actionError.value = null
  notice.value = null
  newStart.value = null
  const current = appointment.value
  if (!current) return
  try {
    const match = (await listPublicDepartments()).find((d) => d.name === current.department)
    departmentSlug.value = match?.slug ?? null
  } catch (err) {
    handleActionError(err)
    return
  }
  if (!departmentSlug.value) {
    actionError.value = t('publicBooking.manage.rescheduleUnavailable')
    return
  }
  rescheduling.value = true
}

async function saveReschedule(): Promise<void> {
  const current = appointment.value
  if (!current || !booking.manageToken || !newStart.value || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    booking.updateAppointment(await rescheduleBooking(current.reference, booking.manageToken, newStart.value))
    notice.value = t('publicBooking.manage.rescheduled')
    rescheduling.value = false
    newStart.value = null
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'conflict') {
      actionError.value = err.serverMessage ?? t('publicBooking.time.taken')
      newStart.value = null
      reloadKey.value++
    } else {
      handleActionError(err)
    }
  } finally {
    busy.value = false
  }
}

function lookUpAnother(): void {
  booking.clear()
  notice.value = null
  sessionExpired.value = false
  resetActions()
  void focusHeading()
}
</script>

<template>
  <section class="manage">
    <h1 ref="heading" class="page-title" tabindex="-1">{{ t('publicBooking.manage.heading') }}</h1>

    <!-- Lookup -->
    <template v-if="!appointment">
      <p class="page-intro">{{ t('publicBooking.manage.intro') }}</p>
      <p v-if="sessionExpired" class="warning" role="alert">{{ t('publicBooking.manage.expired') }}</p>
      <form class="card lookup" novalidate @submit.prevent="find">
        <div class="field">
          <label for="pb-ref">{{ t('publicBooking.manage.reference') }}</label>
          <input
            id="pb-ref"
            v-model="reference"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            :aria-invalid="Boolean(lookupErrors.reference)"
            aria-describedby="pb-ref-hint"
          />
          <p id="pb-ref-hint" class="hint">{{ t('publicBooking.manage.referenceHint') }}</p>
          <p v-if="lookupErrors.reference" class="field-error">{{ lookupErrors.reference }}</p>
        </div>
        <div class="field">
          <label for="pb-phone">{{ t('publicBooking.manage.phone') }}</label>
          <input
            id="pb-phone"
            v-model="phone"
            type="tel"
            inputmode="tel"
            autocomplete="tel-national"
            :aria-invalid="Boolean(lookupErrors.phone)"
          />
          <p v-if="lookupErrors.phone" class="field-error">{{ lookupErrors.phone }}</p>
        </div>
        <div v-if="lookupError" class="api-error" role="alert">
          <p>{{ lookupError }}</p>
        </div>
        <button type="submit" :disabled="finding">
          {{ finding ? t('publicBooking.manage.finding') : t('publicBooking.manage.find') }}
        </button>
      </form>
      <p>
        <RouterLink :to="{ name: 'public-book' }">{{ t('publicBooking.shell.book') }}</RouterLink>
      </p>
    </template>

    <!-- Booking details and actions -->
    <template v-else>
      <p v-if="notice" class="notice" role="status">{{ notice }}</p>

      <PaymentPanel v-if="appointment.status.value === 'pending_payment'" @book-again="$router.push({ name: 'public-book' })" />

      <div class="card">
        <BookingSummary :appointment="appointment" />
      </div>

      <div v-if="actionError" class="api-error" role="alert">
        <p>{{ actionError }}</p>
      </div>

      <!-- Reschedule -->
      <div v-if="rescheduling && departmentSlug" class="card">
        <h2>{{ t('publicBooking.manage.rescheduleHeading') }}</h2>
        <SlotPicker v-model="newStart" :department="departmentSlug" :reload-key="reloadKey" :loader="getPublicAvailability" />
        <p v-if="newStart" class="selected" role="status">
          {{ t('publicBooking.time.selected', { when: formatDateTime(newStart) ?? '' }) }}
        </p>
        <div class="buttons">
          <button type="button" :disabled="!newStart || busy" @click="saveReschedule">
            {{ busy ? t('publicBooking.manage.rescheduleSaving') : t('publicBooking.manage.rescheduleSave') }}
          </button>
          <button type="button" class="secondary" :disabled="busy" @click="rescheduling = false">
            {{ t('publicBooking.manage.rescheduleCancel') }}
          </button>
        </div>
      </div>

      <!-- Cancel confirmation -->
      <div v-else-if="confirmingCancel" class="card" role="alertdialog" aria-labelledby="pb-cancel-q">
        <p id="pb-cancel-q"><strong>{{ t('publicBooking.manage.cancelConfirm') }}</strong></p>
        <div class="field">
          <label for="pb-cancel-reason">{{ t('publicBooking.manage.cancelReason') }}</label>
          <textarea id="pb-cancel-reason" v-model="cancelReason" rows="2" maxlength="500"></textarea>
        </div>
        <div class="buttons">
          <button type="button" class="danger" :disabled="busy" @click="confirmCancel">
            {{ busy ? t('publicBooking.manage.cancelling') : t('publicBooking.manage.cancelYes') }}
          </button>
          <button type="button" class="secondary" :disabled="busy" @click="confirmingCancel = false">
            {{ t('publicBooking.manage.cancelNo') }}
          </button>
        </div>
      </div>

      <div v-else class="buttons actions">
        <button v-if="appointment.can_reschedule" type="button" :disabled="busy" @click="startReschedule">
          {{ t('publicBooking.manage.reschedule') }}
        </button>
        <button v-if="appointment.can_cancel" type="button" class="danger" :disabled="busy" @click="confirmingCancel = true">
          {{ t('publicBooking.manage.cancel') }}
        </button>
        <button type="button" class="secondary" :disabled="busy" @click="refresh">{{ t('publicBooking.manage.refresh') }}</button>
        <button type="button" class="secondary" :disabled="busy" @click="lookUpAnother">
          {{ t('publicBooking.manage.another') }}
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.manage {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.page-title:focus {
  outline: none;
}

.lookup {
  max-width: 28rem;
}

.manage button {
  min-height: var(--touch-target-min);
}

.card h2 {
  margin-top: 0;
  font-size: var(--font-size-lg);
}

.selected {
  font-weight: 700;
  color: var(--color-brand-dark);
}
</style>
