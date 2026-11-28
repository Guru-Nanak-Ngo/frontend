import { afterEach, describe, expect, it, vi } from 'vitest'
import { markTagLost, pairTag, retireTag, scanTag, type ScanResult } from '@/api/tags'
import {
  canOpenRecord,
  cardStateFromTag,
  createDuplicateFilter,
  isBlocking,
  isPlausibleCardValue,
  maskCardValue,
  scanPurpose,
} from '@/domain/cards'

function result(status: string, withPatient: boolean): ScanResult {
  return {
    tag: { id: '01tag', code: 'GNH-TAG-000123', status, has_rfid: false },
    patient: withPatient
      ? { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', gender: 'female', date_of_birth: '1990-04-12', age: 36, phone: null }
      : null,
    visit: null,
    appointments_today: [],
    alerts: [],
  }
}

describe('card states', () => {
  it('maps backend tag statuses to card states', () => {
    expect(cardStateFromTag('available')).toBe('unassigned')
    expect(cardStateFromTag('assigned')).toBe('active')
    expect(cardStateFromTag('lost')).toBe('void')
    expect(cardStateFromTag('retired')).toBe('void')
    expect(cardStateFromTag('expired')).toBe('expired')
    expect(cardStateFromTag('something_new')).toBe('void')
  })

  it('treats expired and void as terminal', () => {
    expect(isBlocking('expired')).toBe(true)
    expect(isBlocking('void')).toBe(true)
    expect(isBlocking('active')).toBe(false)
    expect(isBlocking('unassigned')).toBe(false)
  })

  it('opens a record only for an active card with a patient', () => {
    expect(canOpenRecord(result('assigned', true))).toBe(true)
    expect(canOpenRecord(result('assigned', false))).toBe(false)
    expect(canOpenRecord(result('available', false))).toBe(false)
    expect(canOpenRecord(result('lost', true))).toBe(false)
    expect(canOpenRecord(result('expired', true))).toBe(false)
  })
})

describe('card values', () => {
  it('accepts 4–60 characters only', () => {
    expect(isPlausibleCardValue('GNH-TAG-000123')).toBe(true)
    expect(isPlausibleCardValue(' 123 ')).toBe(false)
    expect(isPlausibleCardValue('x'.repeat(61))).toBe(false)
  })

  it('masks values for display', () => {
    expect(maskCardValue('GNH-TAG-000123')).toBe('••••0123')
    expect(maskCardValue('abc')).toBe('••••')
  })

  it('ignores repeat reads of the same value within the window', () => {
    let now = 0
    const accept = createDuplicateFilter(1500, () => now)
    expect(accept('A1B2')).toBe(true)
    now = 500
    expect(accept('A1B2')).toBe(false)
    expect(accept('C3D4')).toBe(true)
    now = 2500
    expect(accept('C3D4')).toBe(true)
  })

  it('derives the scan purpose from the station role', () => {
    expect(scanPurpose('nurse')).toBe('triage')
    expect(scanPurpose('pharmacist')).toBe('medication')
    expect(scanPurpose(null)).toBe('identification')
  })
})

describe('tags api', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stub(data: unknown = {}) {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data, meta: {}, errors: null })),
    )
    vi.stubGlobal('fetch', fn)
    return fn
  }

  it('scans with POST so the card value never appears in a URL', async () => {
    const fn = stub(result('assigned', true))
    await scanTag('GNH-TAG-000123', 'triage')
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/v1/tags/scan')
    expect(url).not.toContain('000123')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"value":"GNH-TAG-000123","purpose":"triage"}')
  })

  it('pairs, voids as lost and retires on the documented paths', async () => {
    const fn = stub({})
    await pairTag({ value: 'GNH-TAG-000124', patient_id: '01pat', replace: true })
    await markTagLost('01tag', 'Lost on the ward')
    await retireTag('01tag', 'Damaged')
    expect(fn.mock.calls.map((c) => c[0])).toEqual(['/api/v1/tags/pair', '/api/v1/tags/01tag/lost', '/api/v1/tags/01tag/retire'])
    expect((fn.mock.calls[0] as unknown as [string, RequestInit])[1].body).toBe(
      '{"value":"GNH-TAG-000124","patient_id":"01pat","replace":true}',
    )
  })
})
