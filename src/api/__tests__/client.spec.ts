import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ApiError,
  kindForStatus,
  request,
  requestData,
  setTokenProvider,
  setUnauthorizedHandler,
} from '../client'

type FetchMock = ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>

function mockFetch(impl: () => Promise<Response>): FetchMock {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(impl)
  vi.stubGlobal('fetch', fn)
  return fn
}

function envelope(data: unknown, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ success: true, message: 'OK', data, meta: {}, errors: null, ...extra })
}

function sentHeaders(fn: FetchMock): Record<string, string> {
  const [, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
  return init.headers as Record<string, string>
}

describe('api client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    setTokenProvider(() => null)
    setUnauthorizedHandler(null)
  })

  it('maps HTTP statuses to error kinds', () => {
    expect(kindForStatus(400)).toBe('client')
    expect(kindForStatus(401)).toBe('unauthorized')
    expect(kindForStatus(403)).toBe('forbidden')
    expect(kindForStatus(404)).toBe('not_found')
    expect(kindForStatus(409)).toBe('conflict')
    expect(kindForStatus(422)).toBe('validation')
    expect(kindForStatus(429)).toBe('rate_limited')
    expect(kindForStatus(503)).toBe('server')
  })

  it('unwraps the envelope and returns data and meta', async () => {
    const pagination = { current_page: 1, per_page: 15, total: 1, last_page: 1 }
    mockFetch(async () => new Response(envelope([{ id: 'a' }], { meta: { pagination } }), { status: 200 }))
    await expect(request('/users')).resolves.toEqual({ data: [{ id: 'a' }], meta: { pagination } })
  })

  it('requestData returns only data', async () => {
    mockFetch(async () => new Response(envelope({ ok: true }), { status: 200 }))
    await expect(requestData<{ ok: boolean }>('/ping')).resolves.toEqual({ ok: true })
  })

  it('treats a non-envelope JSON body as a server error', async () => {
    mockFetch(async () => new Response('{"hello":"world"}', { status: 200 }))
    await expect(request('/x')).rejects.toMatchObject({ kind: 'server', status: 200 })
  })

  it('reports an HTML page as "not the API" (wrong VITE_API_BASE_URL)', async () => {
    mockFetch(async () => new Response('<!DOCTYPE html><html></html>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
    await expect(request('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({ kind: 'not_api', status: 200 })
  })

  it('sends the Bearer token when one is set, and no cookies', async () => {
    setTokenProvider(() => 'tok-123')
    const fn = mockFetch(async () => new Response(envelope(null), { status: 200 }))
    await request('/x')
    expect(sentHeaders(fn).Authorization).toBe('Bearer tok-123')
    const [, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.credentials).toBeUndefined()
  })

  it('omits Authorization when there is no token', async () => {
    const fn = mockFetch(async () => new Response(envelope(null), { status: 200 }))
    await request('/x')
    expect(sentHeaders(fn).Authorization).toBeUndefined()
  })

  it('throws a forbidden ApiError on 403 without leaking the body or path', async () => {
    mockFetch(async () => new Response('{"secret":"Jane Example"}', { status: 403 }))
    const err = await request('/x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).kind).toBe('forbidden')
    expect((err as ApiError).message).not.toContain('Jane')
    expect((err as ApiError).message).not.toContain('/x')
  })

  it('returns field errors on 422', async () => {
    const body = JSON.stringify({
      success: false,
      message: 'The given data was invalid.',
      data: null,
      meta: {},
      errors: { email: ['The email field is required.'] },
    })
    mockFetch(async () => new Response(body, { status: 422 }))
    const err = (await request('/x', { method: 'POST', body: {} }).catch((e: unknown) => e)) as ApiError
    expect(err.kind).toBe('validation')
    expect(err.fieldErrors).toEqual({ email: ['The email field is required.'] })
  })

  it('keeps the pointers from a 409 conflict', async () => {
    const body = JSON.stringify({
      success: false,
      message: 'A patient with the same first name, phone and date of birth is already registered.',
      data: null,
      meta: {},
      errors: { existing_patient_id: ['01abc'], existing_patient_no: ['GNH-000123'] },
    })
    mockFetch(async () => new Response(body, { status: 409 }))
    const err = (await request('/patients', { method: 'POST', body: {} }).catch((e: unknown) => e)) as ApiError
    expect(err.kind).toBe('conflict')
    expect(err.fieldErrors.existing_patient_id).toEqual(['01abc'])
    expect(err.message).not.toContain('GNH')
  })

  it('returns a rate_limited error on 429', async () => {
    mockFetch(async () => new Response(envelope(null, { success: false }), { status: 429 }))
    await expect(request('/x')).rejects.toMatchObject({ kind: 'rate_limited', status: 429 })
  })

  it('captures the X-Request-Id header on errors', async () => {
    mockFetch(async () => new Response('{}', { status: 500, headers: { 'X-Request-Id': 'req-42' } }))
    await expect(request('/x')).rejects.toMatchObject({ kind: 'server', requestId: 'req-42' })
  })

  it('calls the unauthorized handler on 401', async () => {
    const handler = vi.fn<() => void>()
    setUnauthorizedHandler(handler)
    mockFetch(async () => new Response('{}', { status: 401 }))
    await expect(request('/x')).rejects.toMatchObject({ kind: 'unauthorized' })
    expect(handler).toHaveBeenCalledOnce()
  })

  it('throws a network ApiError when fetch fails', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(request('/x')).rejects.toMatchObject({ kind: 'network', status: null })
  })

  it('sends JSON bodies with a content type', async () => {
    const fn = mockFetch(async () => new Response(null, { status: 204 }))
    await expect(request('/x', { method: 'POST', body: { a: 1 } })).resolves.toEqual({ data: undefined, meta: {} })
    const [, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.body).toBe('{"a":1}')
    expect(sentHeaders(fn)['Content-Type']).toBe('application/json')
  })

  describe('anonymous (public) requests', () => {
    it('never sends the staff token', async () => {
      setTokenProvider(() => 'staff-token')
      const fn = mockFetch(async () => new Response(envelope({}), { status: 200 }))
      await request('/public/x', { anonymous: true })
      expect(sentHeaders(fn).Authorization).toBeUndefined()
    })

    it('does not run the unauthorized handler on 401', async () => {
      const handler = vi.fn<() => void>()
      setUnauthorizedHandler(handler)
      mockFetch(async () => new Response(JSON.stringify({ success: false, message: 'Session expired', data: null }), { status: 401 }))
      await expect(request('/public/x', { anonymous: true })).rejects.toMatchObject({ kind: 'unauthorized' })
      expect(handler).not.toHaveBeenCalled()
    })

    it('keeps the server message for patients', async () => {
      const body = JSON.stringify({ success: false, message: 'This time slot is no longer available.', data: null, errors: null })
      mockFetch(async () => new Response(body, { status: 409 }))
      await expect(request('/public/x', { anonymous: true })).rejects.toMatchObject({
        kind: 'conflict',
        serverMessage: 'This time slot is no longer available.',
      })
    })

    it('does not keep the server message for staff requests', async () => {
      const body = JSON.stringify({ success: false, message: 'Something internal', data: null, errors: null })
      mockFetch(async () => new Response(body, { status: 409 }))
      await expect(request('/x')).rejects.toMatchObject({ kind: 'conflict', serverMessage: null })
    })

    it('sends extra headers', async () => {
      const fn = mockFetch(async () => new Response(envelope({}), { status: 200 }))
      await request('/public/x', { anonymous: true, headers: { 'X-Booking-Token': 'tok' } })
      expect(sentHeaders(fn)['X-Booking-Token']).toBe('tok')
    })
  })
})
