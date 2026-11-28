import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, kindForStatus, request } from '../client'

function mockFetch(impl: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn<() => Promise<Response>>(impl))
}

describe('api client', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('maps HTTP statuses to error kinds', () => {
    expect(kindForStatus(401)).toBe('unauthorized')
    expect(kindForStatus(403)).toBe('forbidden')
    expect(kindForStatus(404)).toBe('not_found')
    expect(kindForStatus(422)).toBe('client')
    expect(kindForStatus(503)).toBe('server')
  })

  it('returns parsed JSON on success', async () => {
    mockFetch(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }))
    await expect(request<{ ok: boolean }>('/ping')).resolves.toEqual({ ok: true })
  })

  it('throws a forbidden ApiError on 403 without leaking the body', async () => {
    mockFetch(async () => new Response('{"secret":"Jane Example"}', { status: 403 }))
    const err = await request('/x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).kind).toBe('forbidden')
    expect((err as ApiError).message).not.toContain('Jane')
    expect((err as ApiError).message).not.toContain('/x')
  })

  it('throws a network ApiError when fetch fails', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(request('/x')).rejects.toMatchObject({ kind: 'network', status: null })
  })

  it('sends JSON bodies with a content type', async () => {
    const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await request('/x', { method: 'POST', body: { a: 1 } })
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.body).toBe('{"a":1}')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
  })
})
