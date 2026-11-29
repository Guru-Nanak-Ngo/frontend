<script setup lang="ts">
/**
 * M-Pesa payment for a `pending_payment` booking (backend payments-mpesa.md ›
 * Public page payment flow). The STK prompt is already sent when the booking is
 * made; this polls payment-status, counts down to payment_due_at, and lets the
 * patient resend the prompt, optionally to another number.
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ApiError } from '@/api/client'
import { getPaymentStatus, payBooking, type PaymentAttempt } from '@/api/publicBooking'
import { isKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { usePublicBookingStore } from '@/stores/publicBooking'
import { formatMoney, publicErrorText } from './publicText'

const POLL_MS = 4000
const FAILED = ['cancelled', 'timeout', 'failed']

const emit = defineEmits<{ 'book-again': [] }>()

const booking = usePublicBookingStore()
const payment = ref<PaymentAttempt | null>(null)
const error = ref<string | null>(null)
const sending = ref(false)
const sentNotice = ref(false)
const otherPhone = ref('')
const phoneError = ref<string | null>(null)
const now = ref(Date.now())

let pollTimer: ReturnType<typeof setTimeout> | undefined
let clockTimer: ReturnType<typeof setInterval> | undefined
let stopped = false

const appointment = computed(() => booking.appointment)
const status = computed(() => appointment.value?.status.value ?? null)
const expired = computed(() => status.value === 'expired')
const paid = computed(
  () => payment.value?.status === 'success' || appointment.value?.fee.payment_status === 'paid',
)
const failed = computed(() => !paid.value && !expired.value && FAILED.includes(payment.value?.status ?? ''))
const waiting = computed(() => !paid.value && !expired.value && !failed.value)
const amount = computed(() =>
  appointment.value ? formatMoney(appointment.value.fee.amount, appointment.value.fee.currency) : '',
)
const secondsLeft = computed(() => {
  const due = appointment.value?.fee.payment_due_at
  if (!due) return null
  const ms = new Date(due).getTime() - now.value
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null
})
const countdown = computed(() => {
  const s = secondsLeft.value
  if (s === null) return null
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})

function stopPolling(): void {
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = undefined
}

function schedulePoll(): void {
  stopPolling()
  if (stopped) return
  pollTimer = setTimeout(() => void poll(), POLL_MS)
}

async function poll(): Promise<void> {
  const current = appointment.value
  const token = booking.manageToken
  if (!current || !token) return
  try {
    const state = await getPaymentStatus(current.reference, token)
    booking.updateAppointment(state.appointment)
    payment.value = state.payment
    error.value = null
  } catch (err) {
    error.value = publicErrorText(err)
    if (err instanceof ApiError && err.kind === 'unauthorized') return // token expired: stop
  }
  if (waiting.value && status.value === 'pending_payment') schedulePoll()
}

async function retry(): Promise<void> {
  const current = appointment.value
  const token = booking.manageToken
  if (!current || !token || sending.value) return
  phoneError.value = null
  const phone = otherPhone.value.trim()
  if (phone && !isKenyanPhone(phone)) {
    phoneError.value = t('publicBooking.errors.phone')
    return
  }
  sending.value = true
  sentNotice.value = false
  try {
    const state = await payBooking(current.reference, token, phone || undefined)
    booking.updateAppointment(state.appointment)
    payment.value = state.payment
    error.value = null
    sentNotice.value = true
    schedulePoll()
  } catch (err) {
    error.value = publicErrorText(err)
  } finally {
    sending.value = false
  }
}

onMounted(() => {
  clockTimer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
  schedulePoll()
})

onBeforeUnmount(() => {
  stopped = true
  stopPolling()
  if (clockTimer) clearInterval(clockTimer)
})
</script>

<template>
  <section v-if="appointment" class="payment card" :aria-labelledby="'pb-payment-heading'">
    <h2 id="pb-payment-heading">{{ t('publicBooking.payment.heading') }}</h2>

    <template v-if="expired">
      <p class="warning" role="alert">{{ t('publicBooking.payment.expired') }}</p>
      <button type="button" @click="emit('book-again')">{{ t('publicBooking.payment.bookAgain') }}</button>
    </template>

    <p v-else-if="paid" class="notice paid" role="status">
      {{
        payment?.receipt
          ? t('publicBooking.payment.paid', { receipt: payment.receipt })
          : t('publicBooking.payment.paidNoReceipt')
      }}
    </p>

    <template v-else>
      <p v-if="waiting" class="prompt">{{ t('publicBooking.payment.prompt', { amount }) }}</p>
      <p v-if="waiting && countdown" class="countdown" aria-live="off">
        {{ t('publicBooking.payment.countdown', { time: countdown }) }}
      </p>
      <p v-if="waiting" class="hint" role="status">{{ t('publicBooking.payment.checking') }}</p>

      <div v-if="failed" class="warning" role="alert">
        <p>{{ t('publicBooking.payment.failed') }}</p>
        <p v-if="payment?.message">{{ payment.message }}</p>
      </div>

      <form class="retry" novalidate @submit.prevent="retry">
        <div class="field">
          <label for="pb-pay-phone">{{ t('publicBooking.payment.otherPhone') }}</label>
          <input
            id="pb-pay-phone"
            v-model="otherPhone"
            type="tel"
            inputmode="tel"
            autocomplete="tel-national"
            :aria-invalid="Boolean(phoneError)"
          />
          <p v-if="phoneError" class="field-error">{{ phoneError }}</p>
        </div>
        <button type="submit" :class="{ secondary: waiting }" :disabled="sending">
          {{ sending ? t('publicBooking.payment.sending') : t('publicBooking.payment.retry') }}
        </button>
      </form>
      <p v-if="sentNotice && waiting" class="hint" role="status">{{ t('publicBooking.payment.sent') }}</p>
    </template>

    <div v-if="error" class="api-error" role="alert">
      <p>{{ error }}</p>
    </div>
  </section>
</template>

<style scoped>
.payment h2 {
  margin-top: 0;
}

.prompt {
  font-weight: 700;
}

.countdown {
  font-size: var(--font-size-xl);
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--color-brand-dark);
}

.retry {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2) var(--space-3);
  margin-top: var(--space-3);
}

.retry .field {
  flex: 1 1 16rem;
  margin: 0;
}

.retry button {
  min-height: var(--touch-target-min);
}
</style>
