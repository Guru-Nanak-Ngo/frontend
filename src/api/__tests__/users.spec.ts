import { afterEach, describe, expect, it, vi } from 'vitest'
import { deleteUser, listUsers, setUserRoles, setUserStatus, updateUser, userListQuery } from '../users'

type FetchMock = ReturnType<typeof vi.fn<(url: string, init: RequestInit) => Promise<Response>>>

function mockFetch(body: unknown = null): FetchMock {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () =>
      new Response(JSON.stringify({ success: true, message: 'OK', data: body, meta: {}, errors: null }), {
        status: 200,
      }),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

function call(fn: FetchMock): { url: string; init: RequestInit } {
  const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
  return { url, init }
}

describe('users api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('builds the list query without empty values', () => {
    expect(userListQuery({})).toBe('')
    expect(userListQuery({ search: '', role: 'nurse', status: '', page: 2, sort: 'name', direction: 'asc' })).toBe(
      '?role=nurse&page=2&sort=name&direction=asc',
    )
  })

  it('lists users with filters', async () => {
    const fn = mockFetch([])
    await listUsers({ role: 'doctor', status: 'active' })
    expect(call(fn).url).toBe('/api/v1/users?role=doctor&status=active')
  })

  it('patches only the given fields', async () => {
    const fn = mockFetch({})
    await updateUser('01abc', { name: 'Demo Nurse' })
    expect(call(fn).url).toBe('/api/v1/users/01abc')
    expect(call(fn).init.method).toBe('PATCH')
    expect(call(fn).init.body).toBe('{"name":"Demo Nurse"}')
  })

  it('sends status with an optional reason', async () => {
    let fn = mockFetch({})
    await setUserStatus('01abc', 'suspended', 'Contract ended')
    expect(call(fn).url).toBe('/api/v1/users/01abc/status')
    expect(call(fn).init.body).toBe('{"status":"suspended","reason":"Contract ended"}')

    vi.unstubAllGlobals()
    fn = mockFetch({})
    await setUserStatus('01abc', 'active')
    expect(call(fn).init.body).toBe('{"status":"active"}')
  })

  it('replaces roles with PUT', async () => {
    const fn = mockFetch({})
    await setUserRoles('01abc', ['nurse', 'supervisor'])
    expect(call(fn).url).toBe('/api/v1/users/01abc/roles')
    expect(call(fn).init.method).toBe('PUT')
    expect(call(fn).init.body).toBe('{"roles":["nurse","supervisor"]}')
  })

  it('encodes ids in paths', async () => {
    const fn = mockFetch(null)
    await deleteUser('a/b')
    expect(call(fn).url).toBe('/api/v1/users/a%2Fb')
    expect(call(fn).init.method).toBe('DELETE')
  })
})
