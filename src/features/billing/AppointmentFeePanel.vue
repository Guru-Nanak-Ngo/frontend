<script setup lang="ts">
/**
 * Appointment fee at reception (backend docs/payments-mpesa.md): M-Pesa or cash
 * when `collect_payment` is allowed, a waiver with a reason when `waive_fee`
 * is. While an M-Pesa prompt is waiting, the appointment is polled until the
 * fee is paid. Check-in needs the fee paid or waived.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ApiError } from '@/api/client'
import { getAppointment, type Appointment } from '@/api/appointments'
import { payAppointmentCash, payAppointmentMpesa, waiveAppointmentFee, type AppointmentPaymentResult } from '@/api/billing'
import ApiErrorMessage from '@/components/ApiErrorMessage.vue'
import { formatKenyanPhone, isKenyanPhone } from '@/domain/phone'
import { t } from '@/i18n'
import { formatMoney } from '@/i18n/format'

const POLL_MS = 4000

const props = defineProps<{ appointment: Appointment }>()
const emit = defineEmits<{ updated: [appointment: Appointment] }>()

const mode = ref<'mpesa' | 'cash' | 'waive' | null>(null)
const phone = ref(formatKenyanPhone(props.appointment.patient?.phone) ?? '')
const phoneError = ref<string | null>(null)
const reference = ref('')
const reason = ref('')
const reasonError = ref(false)
const busy = ref(false)
const notice = ref<string | null>(null)
const error = ref<unknown>(null)
const conflict = ref(false)

let pollTimer: ReturnType<typeof setTimeout> | undefined

const fee = computed(() => props.appointment.fee)
const canCollect = computed(() => props.appointment.allowed_actions.includes('collect_payment'))
const canWaive = computed(() => props.appointment.allowed_actions.includes('waive_fee'))
const waiting = computed(() => fee.value.payment_status === 'pending')
const amount = computed(() => formatMoney(fee.value.amount, fee.value.currency))

function schedulePoll(): void {
  clearTimeout(pollTimer)
  if (waiting.value) {
    pollTimer = setTimeout(async () => {
      try {
        const next = await getAppointment(props.appointment.id)
        if (next.fee.payment_status === 'paid') notice.value = t('billing.fee.paid')
        emit('updated', next)
      } catch (err) {
        error.value = err
      }
    }, POLL_MS)
  }
}

watch(() => props.appointment.fee.payment_status, schedulePoll, { immediate: true })

async function run(action: () => Promise<AppointmentPaymentResult<Appointment>>, message: string): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = null
  conflict.value = false
  notice.value = null
  try {
    const result = await action()
    notice.value = message
    mode.value = null
    emit('updated', result.appointment)
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'conflict') conflict.value = true
    else error.value = err
  } finally {
    busy.value = false
  }
}

function payMpesa(): void {
  phoneError.value = null
  if (phone.value.trim() && !isKenyanPhone(phone.value)) {
    phoneError.value = t('billing.panel.phoneInvalid')
    return
  }
  void run(() => payAppointmentMpesa<Appointment>(props.appointment.id, phone.value.trim() || undefined), t('billing.panel.mpesaSent'))
}

function payCash(): void {
  void run(() => payAppointmentCash<Appointment>(props.appointment.id, reference.value.trim() || undefined), t('billing.panel.cashDone'))
}

function waive(): void {
  reasonError.value = !reason.value.trim()
  if (reasonError.value) return
  void run(() => waiveAppointmentFee<Appointment>(props.appointment.id, reason.value.trim()), t('billing.fee.waived'))
}

onBeforeUnmount(() => clearTimeout(pollTimer))
</script>

<template>
  <div class="fee-panel">
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="conflict" class="warning" role="alert">{{ t('billing.panel.mpesaInProgress') }}</p>
    <ApiErrorMessage v-if="error" :error="error" />

    <div v-if="waiting" class="info" role="status" aria-live="polite">
      <p><strong>{{ t('billing.panel.waitingMpesa', { amount }) }}</strong></p>
      <p class="hint">{{ t('billing.panel.waitingHint') }}</p>
    </div>

    <template v-else-if="canCollect || canWaive">
      <div class="buttons">
        <button v-if="canCollect" type="button" :class="{ secondary: mode !== 'mpesa' }" @click="mode = 'mpesa'">{{ t('billing.panel.mpesa') }}</button>
        <button v-if="canCollect" type="button" :class="{ secondary: mode !== 'cash' }" @click="mode = 'cash'">{{ t('billing.panel.cash') }}</button>
        <button v-if="canWaive" type="button" :class="{ secondary: mode !== 'waive' }" @click="mode = 'waive'">{{ t('billing.panel.waive') }}</button>
      </div>
      <form v-if="mode === 'mpesa'" class="pay-form" novalidate @submit.prevent="payMpesa">
        <div class="field">
          <label for="fee-phone">{{ t('billing.panel.phone') }}</label>
          <input id="fee-phone" v-model="phone" type="tel" inputmode="tel" :aria-invalid="Boolean(phoneError)" />
          <p v-if="phoneError" class="field-error">{{ phoneError }}</p>
        </div>
        <button type="submit" :disabled="busy">{{ t('billing.panel.sendPrompt', { amount }) }}</button>
      </form>
      <form v-if="mode === 'cash'" class="pay-form" novalidate @submit.prevent="payCash">
        <div class="field">
          <label for="fee-ref">{{ t('billing.panel.reference') }}</label>
          <input id="fee-ref" v-model="reference" maxlength="50" />
        </div>
        <button type="submit" :disabled="busy">{{ t('billing.panel.recordCash', { amount }) }}</button>
      </form>
      <form v-if="mode === 'waive'" class="pay-form" novalidate @submit.prevent="waive">
        <div class="field">
          <label for="fee-waive">{{ t('billing.panel.waiveReason') }}</label>
          <input id="fee-waive" v-model="reason" maxlength="500" :aria-invalid="reasonError" />
          <p v-if="reasonError" class="field-error">{{ t('billing.panel.reasonRequired') }}</p>
        </div>
        <button type="submit" class="danger" :disabled="busy">{{ t('billing.panel.confirmWaive', { amount }) }}</button>
      </form>
    </template>

    <ul v-if="props.appointment.payments?.length" class="payments" role="list">
      <li v-for="p in props.appointment.payments" :key="p.id">
        {{ t(`billing.method.${p.method}`) }} · {{ t(`billing.paymentStatus.${p.status}`) }} · {{ formatMoney(p.amount, p.currency ?? fee.currency) }}
        <span v-if="p.mpesa_receipt" class="muted"> · {{ p.mpesa_receipt }}</span>
        <span v-if="p.reference" class="muted"> · {{ p.reference }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.pay-form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-2) var(--space-3);
  margin-top: var(--space-2);
}

.pay-form .field {
  flex: 1 1 14rem;
  margin: 0;
}

.payments {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-4);
  font-size: var(--font-size-sm);
}
</style>
