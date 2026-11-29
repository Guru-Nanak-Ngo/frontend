/**
 * Appointment statuses and actions as the backend defines them (backend
 * docs/appointments.md, AppointmentResource). These are backend-owned
 * values, shown as given. They are not CLAUDE.md's visit statuses (Q16).
 * What a user may do is always the API's `allowed_actions`; this file only
 * says how to call each action and how to show it.
 */
export const APPOINTMENT_STATUSES = [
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
] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

export const PAYMENT_STATUSES = ['not_required', 'unpaid', 'pending', 'paid', 'waived', 'failed'] as const

/** Statuses shown in the board's totals strip, in workflow order. */
export const BOARD_TOTALS: readonly AppointmentStatus[] = [
  'pending_payment',
  'pending',
  'approved',
  'checked_in',
  'in_progress',
  'completed',
  'no_show',
  'cancelled',
]

export type Tone = 'neutral' | 'success' | 'warning' | 'alert'

export function appointmentTone(status: string): Tone {
  switch (status) {
    case 'pending_payment':
    case 'pending':
      return 'warning'
    case 'checked_in':
    case 'in_progress':
    case 'completed':
      return 'success'
    case 'cancelled':
    case 'rejected':
    case 'no_show':
    case 'expired':
      return 'alert'
    default:
      return 'neutral'
  }
}

export interface ActionSpec {
  /** Path segment after /appointments/{id}/. */
  endpoint: string
  /** `reason` is required by the backend. */
  needsReason: boolean
  /** An optional `note` can be sent. */
  allowsNote: boolean
  /** Safe to run with one click on the board (no input needed). */
  quick: boolean
  /** Needs a new slot from the slot picker (reschedule). */
  needsSlot?: boolean
}

/**
 * Actions the front end runs through the generic action panel. Payment actions
 * (`collect_payment`, `waive_fee`) have their own fee panel (PAYMENT_ACTIONS).
 * Never shown unless in `allowed_actions`.
 */
export const APPOINTMENT_ACTIONS: Record<string, ActionSpec> = {
  approve: { endpoint: 'approve', needsReason: false, allowsNote: true, quick: true },
  check_in: { endpoint: 'check-in', needsReason: false, allowsNote: false, quick: true },
  start: { endpoint: 'start', needsReason: false, allowsNote: false, quick: true },
  complete: { endpoint: 'complete', needsReason: false, allowsNote: true, quick: true },
  no_show: { endpoint: 'no-show', needsReason: false, allowsNote: true, quick: false },
  reject: { endpoint: 'reject', needsReason: true, allowsNote: false, quick: false },
  cancel: { endpoint: 'cancel', needsReason: true, allowsNote: false, quick: false },
  reschedule: { endpoint: 'reschedule', needsReason: false, allowsNote: false, quick: false, needsSlot: true },
}

/** Order buttons are shown in: forward steps first, then exits. */
const ACTION_ORDER = ['approve', 'check_in', 'start', 'complete', 'reschedule', 'no_show', 'reject', 'cancel']

/** The supported subset of `allowed_actions`, in display order. */
export function supportedActions(allowed: readonly string[]): string[] {
  return ACTION_ORDER.filter((action) => allowed.includes(action))
}

export function quickActions(allowed: readonly string[]): string[] {
  return supportedActions(allowed).filter((action) => APPOINTMENT_ACTIONS[action]?.quick)
}

/**
 * Allowed actions that open another screen instead of calling an endpoint:
 * `register` (patient still provisional) → the registration workflow;
 * `record_vitals` (checked in, not yet triaged) → the visit's triage page.
 */
export const NAVIGATION_ACTIONS = ['register', 'record_vitals'] as const

/** Handled by the appointment fee panel (features/billing/AppointmentFeePanel.vue). */
export const PAYMENT_ACTIONS = ['collect_payment', 'waive_fee'] as const

export function needsRegistration(allowed: readonly string[]): boolean {
  return allowed.includes('register')
}

export function needsTriage(allowed: readonly string[]): boolean {
  return allowed.includes('record_vitals')
}

/** Actions the API allows that this screen can't do yet (shown as a hint). */
export function unsupportedActions(allowed: readonly string[]): string[] {
  return allowed.filter(
    (action) =>
      !(action in APPOINTMENT_ACTIONS) &&
      !(NAVIGATION_ACTIONS as readonly string[]).includes(action) &&
      !(PAYMENT_ACTIONS as readonly string[]).includes(action),
  )
}

/** Adds days to a YYYY-MM-DD date (calendar arithmetic, no time zones). */
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number]
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return date.toISOString().slice(0, 10)
}
