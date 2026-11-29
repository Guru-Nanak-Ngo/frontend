/**
 * Public booking API: patients book and manage appointments without signing in
 * (backend docs/public-booking.md and payments-mpesa.md › Public page payment flow).
 *
 * Every call is `anonymous`: no staff token is sent and a 401 never signs staff out.
 * Endpoints under /appointments/{reference} need the manage token from booking or
 * lookup, sent as `X-Booking-Token` (valid 30 minutes).
 */
import { requestData } from './client'
import type { Availability } from './scheduling'

const BASE = '/public'

export interface LabelledValue {
  value: string
  label: string
}

export interface BookingConfig {
  hospital: { name: string; phone: string | null; email: string | null; address: string | null }
  booking: {
    enabled: boolean
    requires_approval: boolean
    min_lead_minutes: number
    max_days_ahead: number
    allow_cancel: boolean
    allow_reschedule: boolean
    cancel_cutoff_hours: number
    max_reschedules: number
  }
  payments: {
    fees_enabled: boolean
    payment_timing: 'at_booking' | 'on_approval' | string
    payment_window_minutes: number
    currency: string
    mpesa_enabled: boolean
  }
  visit_types: LabelledValue[]
  timezone: string
}

export interface PublicDepartment {
  slug: string
  name: string
  description: string | null
}

export interface PublicPractitioner {
  id: string
  name: string
  title: string | null
  specialty: string | null
  bio: string | null
}

export interface FeeQuote {
  required: boolean
  amount: number
  currency: string
  label: string
}

export type PublicAppointmentStatus =
  | 'pending_payment'
  | 'pending'
  | 'approved'
  | 'checked_in'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'rejected'
  | 'no_show'
  | 'expired'

export interface PublicAppointment {
  reference: string
  status: { value: PublicAppointmentStatus; label: string }
  start_at: string
  end_at: string
  visit_type: LabelledValue
  reason: string | null
  department: string
  practitioner: string | null
  patient: { first_name: string; phone: string }
  fee: { amount: number; currency: string; payment_status: string; payment_due_at: string | null }
  rejection_reason: string | null
  cancellation_reason: string | null
  can_cancel: boolean
  can_reschedule: boolean
  created_at: string
}

export interface BookingSession {
  appointment: PublicAppointment
  manage_token: string
  manage_token_expires_at: string
}

export interface PaymentAttempt {
  method: string
  status: 'pending' | 'success' | 'cancelled' | 'timeout' | 'failed' | string
  message: string | null
  receipt: string | null
  phone: string | null
  requested_at: string | null
}

export interface PaymentState {
  appointment: PublicAppointment
  payment: PaymentAttempt | null
}

export interface NewBooking {
  first_name: string
  last_name: string
  other_names?: string
  gender?: 'male' | 'female' | 'other'
  date_of_birth: string
  phone: string
  email?: string
  department: string
  practitioner?: string
  start_at: string
  visit_type?: string
  reason?: string
  consent: boolean
  /** Honeypot: must stay empty. */
  website: string
}

export interface PublicAvailabilityParams {
  department?: string
  practitioner?: string
  date_from: string
  date_to?: string
}

function token(manageToken: string): Record<string, string> {
  return { 'X-Booking-Token': manageToken }
}

/** Reference in the API path only (backend design), never in a page URL. */
function appointmentPath(reference: string, suffix = ''): string {
  return `${BASE}/appointments/${encodeURIComponent(reference)}${suffix}`
}

/** Works even while online booking is switched off. */
export function getBookingConfig(): Promise<BookingConfig> {
  return requestData<BookingConfig>(`${BASE}/booking-config`, { anonymous: true })
}

export function listPublicDepartments(): Promise<PublicDepartment[]> {
  return requestData<PublicDepartment[]>(`${BASE}/departments`, { anonymous: true })
}

export function listPublicPractitioners(department: string): Promise<PublicPractitioner[]> {
  return requestData<PublicPractitioner[]>(`${BASE}/departments/${encodeURIComponent(department)}/practitioners`, {
    anonymous: true,
  })
}

/** Same shape as staff availability, without doctor names. Range ≤ 14 days. */
export function getPublicAvailability(params: PublicAvailabilityParams, signal?: AbortSignal): Promise<Availability> {
  const q = new URLSearchParams()
  if (params.department) q.set('department', params.department)
  if (params.practitioner) q.set('practitioner', params.practitioner)
  q.set('date_from', params.date_from)
  if (params.date_to) q.set('date_to', params.date_to)
  return requestData<Availability>(`${BASE}/availability?${q.toString()}`, { signal, anonymous: true })
}

export function getFeeQuote(department: string, practitioner?: string, visitType?: string): Promise<FeeQuote> {
  const q = new URLSearchParams({ department })
  if (practitioner) q.set('practitioner', practitioner)
  if (visitType) q.set('visit_type', visitType)
  return requestData<FeeQuote>(`${BASE}/fees/quote?${q.toString()}`, { anonymous: true })
}

export function createBooking(booking: NewBooking): Promise<BookingSession> {
  return requestData<BookingSession>(`${BASE}/appointments`, { method: 'POST', body: booking, anonymous: true })
}

/** 404 for a wrong reference or phone alike. */
export function lookupBooking(reference: string, phone: string): Promise<BookingSession> {
  return requestData<BookingSession>(`${BASE}/appointments/lookup`, {
    method: 'POST',
    body: { reference, phone },
    anonymous: true,
  })
}

export function getBooking(reference: string, manageToken: string): Promise<PublicAppointment> {
  return requestData<PublicAppointment>(appointmentPath(reference), { headers: token(manageToken), anonymous: true })
}

export function cancelBooking(reference: string, manageToken: string, reason?: string): Promise<PublicAppointment> {
  return requestData<PublicAppointment>(appointmentPath(reference, '/cancel'), {
    method: 'POST',
    body: reason ? { reason } : {},
    headers: token(manageToken),
    anonymous: true,
  })
}

export function rescheduleBooking(
  reference: string,
  manageToken: string,
  startAt: string,
  practitioner?: string,
): Promise<PublicAppointment> {
  return requestData<PublicAppointment>(appointmentPath(reference, '/reschedule'), {
    method: 'POST',
    body: practitioner ? { start_at: startAt, practitioner } : { start_at: startAt },
    headers: token(manageToken),
    anonymous: true,
  })
}

/** Sends a new M-Pesa prompt, optionally to another number. */
export function payBooking(reference: string, manageToken: string, phone?: string): Promise<PaymentState> {
  return requestData<PaymentState>(appointmentPath(reference, '/pay'), {
    method: 'POST',
    body: phone ? { phone } : {},
    headers: token(manageToken),
    anonymous: true,
  })
}

export function getPaymentStatus(reference: string, manageToken: string): Promise<PaymentState> {
  return requestData<PaymentState>(appointmentPath(reference, '/payment-status'), {
    headers: token(manageToken),
    anonymous: true,
  })
}
