import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateTags, listTags, pairTag, registerTag, releaseTag, updateTag } from '../tags'

type FetchMock = ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>

function mockFetch(body: unknown = null, meta: unknown = {}): FetchMock {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify({ success: true, message: 'OK', data: body, meta, errors: null }), { status: 200 }),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

function call(fn: FetchMock): { url: string; method: string; body: unknown } {
  const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
  return { url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined }
}

describe('tags inventory api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists with filters, skipping empty values, and returns counts', async () => {
    const fn = mockFetch([], { counts: { available: 3 }, pagination: { current_page: 1, per_page: 50, total: 3, last_page: 1 } })
    const result = await listTags({ status: 'available', label: 'Batch A', q: '', page: 2, per_page: 50 })
    expect(call(fn).url).toBe('/api/v1/tags?status=available&label=Batch+A&page=2&per_page=50')
    expect(result.counts).toEqual({ available: 3 })
  })

  it('generates a batch, with or without a label', async () => {
    let fn = mockFetch([])
    await generateTags(20, 'Batch A')
    expect(call(fn)).toEqual({ url: '/api/v1/tags/batch', method: 'POST', body: { count: 20, label: 'Batch A' } })
    vi.unstubAllGlobals()
    fn = mockFetch([])
    await generateTags(5)
    expect(call(fn).body).toEqual({ count: 5 })
  })

  it('registers, updates and releases a card', async () => {
    let fn = mockFetch({})
    await registerTag({ rfid_uid: '04A1B2C3' })
    expect(call(fn)).toEqual({ url: '/api/v1/tags', method: 'POST', body: { rfid_uid: '04A1B2C3' } })
    vi.unstubAllGlobals()
    fn = mockFetch({})
    await updateTag('01card', { label: null, rfid_uid: '04FF' })
    expect(call(fn)).toEqual({ url: '/api/v1/tags/01card', method: 'PATCH', body: { label: null, rfid_uid: '04FF' } })
    vi.unstubAllGlobals()
    fn = mockFetch(null)
    await releaseTag('01card')
    expect(call(fn)).toEqual({ url: '/api/v1/tags/01card/release', method: 'POST', body: {} })
  })

  it('sends open_visit when linking a card to a walk-in', async () => {
    const fn = mockFetch({})
    await pairTag({ value: 'GNH-TAG-000300', patient_id: '01pat', open_visit: true })
    expect(call(fn).body).toEqual({ value: 'GNH-TAG-000300', patient_id: '01pat', open_visit: true })
  })
})
