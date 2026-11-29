import { afterEach, describe, expect, it, vi } from 'vitest'
import { cancelLabOrder, collectSamples, createLabOrder, labScan, listLabOrders, recordLabResults } from '../lab'

type FetchMock = ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>

function mockFetch(body: unknown = {}): FetchMock {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify({ success: true, message: 'OK', data: body, meta: {}, errors: null }), { status: 200 }),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

function call(fn: FetchMock, n = 0): { url: string; body: unknown } {
  const [url, init] = fn.mock.calls[n] as unknown as [string, RequestInit]
  return { url, body: init.body ? JSON.parse(String(init.body)) : undefined }
}

describe('lab api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists with filters and skips empty ones', async () => {
    const fn = mockFetch([])
    await listLabOrders({ status: '', priority: 'stat', q: 'LAB-000123', page: 2 })
    expect(call(fn).url).toBe('/api/v1/lab-orders?priority=stat&q=LAB-000123&page=2')
  })

  it('posts scans and actions with the documented bodies', async () => {
    const fn = mockFetch()
    await labScan('GNH-TAG-000016')
    await labScan('GNH-TAG-000016', '01order')
    await collectSamples('01order', { scan_value: 'GNH-TAG-000016' })
    await recordLabResults('01item', { HB: '10.9' })
    await cancelLabOrder('01order', 'Duplicate')
    await createLabOrder('01visit', { tests: ['FBC'], priority: 'urgent' })
    expect(fn.mock.calls.map((_, i) => call(fn, i))).toEqual([
      { url: '/api/v1/lab/scan', body: { value: 'GNH-TAG-000016' } },
      { url: '/api/v1/lab/scan', body: { value: 'GNH-TAG-000016', lab_order_id: '01order' } },
      { url: '/api/v1/lab-orders/01order/collect', body: { scan_value: 'GNH-TAG-000016' } },
      { url: '/api/v1/lab-order-items/01item/results', body: { results: { HB: '10.9' } } },
      { url: '/api/v1/lab-orders/01order/cancel', body: { reason: 'Duplicate' } },
      { url: '/api/v1/visits/01visit/lab-orders', body: { tests: ['FBC'], priority: 'urgent' } },
    ])
  })
})
