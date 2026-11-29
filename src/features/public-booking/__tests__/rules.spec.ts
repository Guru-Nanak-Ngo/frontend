import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/client'
import { messages } from '@/i18n'
import { usePublicBookingStore } from '@/stores/publicBooking'
import { emptyDetails, validateDetails } from '../bookingRules'
import { PUBLIC_STATUSES, publicErrorText, statusText } from '../publicText'
import { session } from './fixtures'

const TODAY = '2026-11-30'

function valid() {
  return {
    ...emptyDetails(),
    first_name: 'Demo',
    last_name: 'Patient',
    date_of_birth: '1990-04-12',
    phone: '0712 000 001',
    consent: true,
  }
}

describe('validateDetails', () => {
  it('accepts a complete form', () => {
    expect(validateDetails(valid(), TODAY)).toEqual({})
  })

  it('requires names, date of birth, phone and consent', () => {
    expect(validateDetails(emptyDetails(), TODAY)).toEqual({
      first_name: 'publicBooking.errors.required',
      last_name: 'publicBooking.errors.required',
      date_of_birth: 'publicBooking.errors.required',
      phone: 'publicBooking.errors.required',
      consent: 'publicBooking.errors.consent',
    })
  })

  it('rejects a non-Kenyan phone, a future date of birth and a bad email', () => {
    const errors = validateDetails({ ...valid(), phone: '12345', date_of_birth: '2027-01-01', email: 'nope' }, TODAY)
    expect(errors).toEqual({
      phone: 'publicBooking.errors.phone',
      date_of_birth: 'publicBooking.errors.dobFuture',
      email: 'publicBooking.errors.email',
    })
  })

  it('accepts other Kenyan phone formats', () => {
    for (const phone of ['+254712000001', '254112000001', '0112000001']) {
      expect(validateDetails({ ...valid(), phone }, TODAY).phone).toBeUndefined()
    }
  })

  it('limits name length to 80', () => {
    expect(validateDetails({ ...valid(), first_name: 'a'.repeat(81) }, TODAY).first_name).toBe('publicBooking.errors.tooLong')
  })
})

describe('statusText', () => {
  it('has a patient message for every status in both languages', () => {
    for (const status of PUBLIC_STATUSES) {
      expect(messages.en.publicBooking.status[status]).toBeTruthy()
      expect(messages.sw.publicBooking.status[status]).toBeTruthy()
    }
    expect(statusText('approved')).toBe('Confirmed. Please arrive 15 minutes early.')
  })
})

describe('publicErrorText', () => {
  it('uses our own text for closed, rate-limited and expired sessions', () => {
    expect(publicErrorText(new ApiError('server', 503, null, {}, 'Call us'))).toBe(messages.en.publicBooking.errors.closed)
    expect(publicErrorText(new ApiError('rate_limited', 429))).toBe(messages.en.publicBooking.errors.rateLimited)
    expect(publicErrorText(new ApiError('unauthorized', 401))).toBe(messages.en.publicBooking.manage.expired)
  })

  it('shows the server rule message for business-rule refusals', () => {
    const err = new ApiError('validation', 422, null, {}, 'Appointments cannot be cancelled online less than 2 hours before.')
    expect(publicErrorText(err)).toBe('Appointments cannot be cancelled online less than 2 hours before.')
  })
})

describe('public booking store', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('keeps the session in memory and knows when the token expired', () => {
    const store = usePublicBookingStore()
    store.setSession(session({}, '2026-11-30T12:30:00+03:00'))
    expect(store.appointment?.reference).toBe('APT-TEST01')
    expect(store.isTokenValid(new Date('2026-11-30T12:00:00+03:00').getTime())).toBe(true)
    expect(store.isTokenValid(new Date('2026-11-30T12:31:00+03:00').getTime())).toBe(false)
    store.clear()
    expect(store.appointment).toBeNull()
    expect(store.isTokenValid()).toBe(false)
  })

  it('never writes the booking to web storage', () => {
    localStorage.clear()
    sessionStorage.clear()
    usePublicBookingStore().setSession(session())
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })
})
