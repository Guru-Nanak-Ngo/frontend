/** Patient-facing wording for statuses, errors and money on the public booking site. */
import { ApiError, apiErrorMessageKey } from '@/api/client'
import type { PublicAppointmentStatus } from '@/api/publicBooking'
import { locale, t } from '@/i18n'

export const PUBLIC_STATUSES: readonly PublicAppointmentStatus[] = [
  'pending_payment',
  'pending',
  'approved',
  'checked_in',
  'in_progress',
  'completed',
  'cancelled',
  'rejected',
  'no_show',
  'expired',
]

/** One sentence telling the patient what the status means (backend docs/public-booking.md). */
export function statusText(status: string): string {
  return PUBLIC_STATUSES.includes(status as PublicAppointmentStatus)
    ? t(`publicBooking.status.${status}`)
    : status
}

export type StatusTone = 'success' | 'warning' | 'alert' | 'neutral'

export function statusTone(status: string): StatusTone {
  if (status === 'approved' || status === 'completed' || status === 'checked_in' || status === 'in_progress') return 'success'
  if (status === 'pending' || status === 'pending_payment') return 'warning'
  if (status === 'rejected' || status === 'expired' || status === 'no_show') return 'alert'
  return 'neutral'
}

/**
 * Message for a failed public call. Known cases use our own (translated) text;
 * business-rule refusals (e.g. "cannot cancel less than 2 hours before") come from
 * the server as-is because only it knows the rule.
 */
export function publicErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) return t('errors.server')
  if (error.status === 503) return t('publicBooking.errors.closed')
  if (error.kind === 'rate_limited') return t('publicBooking.errors.rateLimited')
  if (error.kind === 'unauthorized') return t('publicBooking.manage.expired')
  if ((error.kind === 'validation' || error.kind === 'conflict') && error.serverMessage) return error.serverMessage
  return t(apiErrorMessageKey[error.kind])
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat(locale.value === 'sw' ? 'sw-KE' : 'en-KE', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount)
  } catch {
    return `${currency} ${amount}`
  }
}
