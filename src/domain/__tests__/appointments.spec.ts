import { afterEach, describe, expect, it, vi } from 'vitest'
import { getBoard, runAppointmentAction } from '@/api/appointments'
import { hospitalToday, formatTime } from '@/i18n/format'
import { addDays, appointmentTone, quickActions, supportedActions, unsupportedActions } from '../appointments'

describe('allowed_actions handling', () => {
  const allowed = ['cancel', 'reschedule', 'check_in', 'collect_payment', 'approve', 'something_new']

  it('shows only supported actions, in workflow order, and never invents any', () => {
    expect(supportedActions(allowed)).toEqual(['approve', 'check_in', 'reschedule', 'cancel'])
    expect(supportedActions([])).toEqual([])
  })

  it('separates one-click steps from ones that need input', () => {
    expect(quickActions(allowed)).toEqual(['approve', 'check_in'])
    expect(quickActions(['reject', 'no_show'])).toEqual([])
  })

  it('reports actions this screen cannot do yet', () => {
    expect(unsupportedActions(allowed)).toEqual(['something_new']) // payment actions have the fee panel
  })

  it('colours statuses', () => {
    expect(appointmentTone('pending')).toBe('warning')
    expect(appointmentTone('in_progress')).toBe('success')
    expect(appointmentTone('no_show')).toBe('alert')
    expect(appointmentTone('approved')).toBe('neutral')
  })
})

describe('appointments api', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stub(data: unknown = {}) {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data, meta: {}, errors: null })),
    )
    vi.stubGlobal('fetch', fn)
    return fn
  }

  it('maps action names to the backend paths', async () => {
    let fn = stub()
    await runAppointmentAction('01a', 'check_in')
    expect(fn.mock.calls[0]?.[0]).toBe('/api/v1/appointments/01a/check-in')
    vi.unstubAllGlobals()
    fn = stub()
    await runAppointmentAction('01a', 'no_show', { note: 'Called twice', reason: 'ignored' })
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/v1/appointments/01a/no-show')
    expect(init.body).toBe('{"note":"Called twice"}')
  })

  it('sends a reason for reject and cancel', async () => {
    const fn = stub()
    await runAppointmentAction('01a', 'reject', { reason: 'Doctor away' })
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/v1/appointments/01a/reject')
    expect(init.body).toBe('{"reason":"Doctor away"}')
  })

  it('refuses actions it does not know, and reschedule (it needs a slot)', () => {
    expect(() => runAppointmentAction('01a', 'collect_payment')).toThrow('Unsupported appointment action')
    expect(() => runAppointmentAction('01a', 'reschedule')).toThrow('Unsupported appointment action')
  })

  it('adds calendar days across month ends', () => {
    expect(addDays('2026-11-29', 6)).toBe('2026-12-05')
    expect(addDays('2026-12-01', -7)).toBe('2026-11-24')
  })

  it('loads the board for a date and department', async () => {
    const fn = stub({ date: '2026-11-30', totals: {}, practitioners: [] })
    await getBoard('2026-11-30', 'general-opd')
    expect(fn.mock.calls[0]?.[0]).toBe('/api/v1/appointments/board?date=2026-11-30&department=general-opd')
  })
})

describe('hospital time', () => {
  it('uses Nairobi time whatever the PC time zone', () => {
    // 21:30 UTC is 00:30 the next day in Nairobi (UTC+3).
    expect(hospitalToday(new Date('2026-11-29T21:30:00Z'))).toBe('2026-11-30')
    expect(formatTime('2026-11-30T06:00:00Z')).toBe('09:00')
  })
})
