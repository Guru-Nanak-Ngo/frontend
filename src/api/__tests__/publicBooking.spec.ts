import { afterEach, describe, expect, it, vi } from 'vitest'
import { setTokenProvider } from '../client'
import {
  cancelBooking,
  createBooking,
  getPaymentStatus,
  getPublicAvailability,
  lookupBooking,
  payBooking,
  rescheduleBooking,
  type NewBooking,
} from '../publicBooking'

type FetchMock = ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>

function mockFetch(data: unknown = {}): FetchMock {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify({ success: true, message: 'OK', data, meta: {}, errors: null }), { status: 200 }),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

function call(fn: FetchMock, index = 0): { url: string; init: RequestInit; headers: Record<string, string> } {
  const [url, init] = fn.mock.calls[index] as unknown as [string, RequestInit]
  return { url, init, headers: init.headers as Record<string, string> }
}

describe('public booking api', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    setTokenProvider(() => null)
  })

  it('asks for availability by department and optional doctor', async () => {
    const fn = mockFetch({ timezone: 'Africa/Nairobi', days: [] })
    await getPublicAvailability({ department: 'dental', practitioner: 'p1', date_from: '2026-12-01', date_to: '2026-12-07' })
    expect(call(fn).url).toBe(
      '/api/v1/public/availability?department=dental&practitioner=p1&date_from=2026-12-01&date_to=2026-12-07',
    )
  })

  it('books with the details in the body, never the URL, and without a staff token', async () => {
    setTokenProvider(() => 'staff-token')
    const fn = mockFetch()
    const booking: NewBooking = {
      first_name: 'Test',
      last_name: 'Patient',
      date_of_birth: '1990-01-01',
      phone: '0712345678',
      department: 'dental',
      start_at: '2026-12-01T09:00:00+03:00',
      consent: true,
      website: '',
    }
    await createBooking(booking)
    const { url, init, headers } = call(fn)
    expect(url).toBe('/api/v1/public/appointments')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body as string)).toEqual(booking)
    expect(headers.Authorization).toBeUndefined()
  })

  it('looks up with reference and phone in the body', async () => {
    const fn = mockFetch()
    await lookupBooking('APT-7K3QX9', '0712345678')
    expect(call(fn).url).toBe('/api/v1/public/appointments/lookup')
    expect(JSON.parse(call(fn).init.body as string)).toEqual({ reference: 'APT-7K3QX9', phone: '0712345678' })
  })

  it('sends the manage token on booking actions', async () => {
    const fn = mockFetch()
    await cancelBooking('APT-1', 'tok', 'Feeling better')
    await rescheduleBooking('APT-1', 'tok', '2026-12-02T10:00:00+03:00')
    await payBooking('APT-1', 'tok', '0799888777')
    await getPaymentStatus('APT-1', 'tok')

    expect(call(fn, 0).url).toBe('/api/v1/public/appointments/APT-1/cancel')
    expect(JSON.parse(call(fn, 0).init.body as string)).toEqual({ reason: 'Feeling better' })
    expect(JSON.parse(call(fn, 1).init.body as string)).toEqual({ start_at: '2026-12-02T10:00:00+03:00' })
    expect(JSON.parse(call(fn, 2).init.body as string)).toEqual({ phone: '0799888777' })
    expect(call(fn, 3).url).toBe('/api/v1/public/appointments/APT-1/payment-status')
    for (let i = 0; i < 4; i++) expect(call(fn, i).headers['X-Booking-Token']).toBe('tok')
  })
})
