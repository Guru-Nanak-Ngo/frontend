import { describe, expect, it } from 'vitest'
import type { RouteLocationNormalized } from 'vue-router'
import { resolveAccess, safeRedirect, type AccessState } from '../guard'

function route(name: string, meta: RouteLocationNormalized['meta'] = {}, query = {}): RouteLocationNormalized {
  return { name, meta, query, fullPath: `/${name}` } as unknown as RouteLocationNormalized
}

const signedOut: AccessState = { isAuthenticated: false, isWebUser: false, can: () => false }
const staff = (perms: string[] = []): AccessState => ({
  isAuthenticated: true,
  isWebUser: true,
  can: (p) => perms.includes(p),
})
const patientOnly: AccessState = { isAuthenticated: true, isWebUser: false, can: () => false }

describe('resolveAccess', () => {
  it('sends signed-out users to login, remembering where they were going', () => {
    expect(resolveAccess(route('users'), signedOut)).toEqual({ name: 'login', query: { redirect: '/users' } })
    expect(resolveAccess(route('home'), signedOut)).toEqual({ name: 'welcome' })
  })

  it('lets anyone open public routes', () => {
    expect(resolveAccess(route('not-found', { public: true }), signedOut)).toBe(true)
    expect(resolveAccess(route('login', { public: true }), signedOut)).toBe(true)
  })

  it('moves signed-in users away from the landing page', () => {
    expect(resolveAccess(route('welcome', { public: true }), staff())).toEqual({ name: 'home' })
    expect(resolveAccess(route('welcome', { public: true }), signedOut)).toBe(true)
  })

  it('moves signed-in users away from the login page', () => {
    expect(resolveAccess(route('login', { public: true }), staff())).toEqual({ name: 'home' })
    expect(resolveAccess(route('login', { public: true }, { redirect: '/users' }), staff())).toBe('/users')
  })

  it('blocks patient-only accounts from staff screens', () => {
    expect(resolveAccess(route('home'), patientOnly)).toEqual({ name: 'access-denied' })
    expect(resolveAccess(route('access-denied'), patientOnly)).toBe(true)
  })

  it('checks the route permission', () => {
    const to = route('users', { permission: 'users.view' })
    expect(resolveAccess(to, staff())).toEqual({ name: 'access-denied' })
    expect(resolveAccess(to, staff(['users.view']))).toBe(true)
  })
})

describe('safeRedirect', () => {
  it('allows same-app paths only', () => {
    expect(safeRedirect('/users')).toBe('/users')
    expect(safeRedirect('//evil.example')).toBeNull()
    expect(safeRedirect('/\\evil.example')).toBeNull()
    expect(safeRedirect('https://evil.example')).toBeNull()
    expect(safeRedirect(undefined)).toBeNull()
    expect(safeRedirect(['/users'])).toBeNull()
  })
})
