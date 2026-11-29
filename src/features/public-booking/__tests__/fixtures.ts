/** Fictional test data only (CLAUDE.md rule 1). Shapes follow backend docs/public-booking.md. */
import type { BookingConfig, BookingSession, PublicAppointment } from '@/api/publicBooking'

export function config(overrides: { booking?: Partial<BookingConfig['booking']>; payments?: Partial<BookingConfig['payments']> } = {}): BookingConfig {
  return {
    hospital: { name: 'Guru Nanak Hospital', phone: '+254 700 000 000', email: 'info@example.test', address: 'Nairobi' },
    booking: {
      enabled: true,
      requires_approval: true,
      min_lead_minutes: 60,
      max_days_ahead: 30,
      allow_cancel: true,
      allow_reschedule: true,
      cancel_cutoff_hours: 2,
      max_reschedules: 2,
      ...overrides.booking,
    },
    payments: {
      fees_enabled: false,
      payment_timing: 'at_booking',
      payment_window_minutes: 15,
      currency: 'KES',
      mpesa_enabled: false,
      ...overrides.payments,
    },
    visit_types: [
      { value: 'new', label: 'New consultation' },
      { value: 'follow_up', label: 'Follow-up' },
    ],
    timezone: 'Africa/Nairobi',
  }
}

export function appointment(overrides: Partial<PublicAppointment> = {}): PublicAppointment {
  return {
    reference: 'APT-TEST01',
    status: { value: 'pending', label: 'Awaiting approval' },
    start_at: '2099-01-05T09:00:00+03:00',
    end_at: '2099-01-05T09:30:00+03:00',
    visit_type: { value: 'new', label: 'New consultation' },
    reason: null,
    department: 'Dental Clinic',
    practitioner: null,
    patient: { first_name: 'Demo', phone: '2547•••••001' },
    fee: { amount: 0, currency: 'KES', payment_status: 'not_required', payment_due_at: null },
    rejection_reason: null,
    cancellation_reason: null,
    can_cancel: true,
    can_reschedule: true,
    created_at: '2099-01-01T12:00:00+03:00',
    ...overrides,
  }
}

export function session(overrides: Partial<PublicAppointment> = {}, expiresAt = '2999-01-01T00:00:00+03:00'): BookingSession {
  return { appointment: appointment(overrides), manage_token: 'tok-test', manage_token_expires_at: expiresAt }
}
