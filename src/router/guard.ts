/**
 * Route access rules. The server enforces every permission; this only decides
 * what to show. Hiding a screen is not security.
 */
import type { RouteLocationNormalized, RouteLocationRaw, Router } from 'vue-router'
import { setTokenProvider, setUnauthorizedHandler } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import './meta'

export interface AccessState {
  isAuthenticated: boolean
  isWebUser: boolean
  can: (permission: string) => boolean
}

/** Only same-app paths are allowed as a post-login redirect (no open redirects). */
export function safeRedirect(value: unknown): string | null {
  if (typeof value !== 'string') return null
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return null
  return value
}

export function resolveAccess(to: RouteLocationNormalized, auth: AccessState): true | RouteLocationRaw {
  if (to.meta.public) {
    if ((to.name === 'login' || to.name === 'welcome') && auth.isAuthenticated) {
      return safeRedirect(to.query.redirect) ?? { name: 'home' }
    }
    return true
  }
  if (!auth.isAuthenticated) {
    // The landing page lets staff pick their role; deep links go straight to sign-in.
    return to.name === 'home' ? { name: 'welcome' } : { name: 'login', query: { redirect: to.fullPath } }
  }
  if (to.name === 'access-denied') return true
  if (!auth.isWebUser) return { name: 'access-denied' }
  if (to.meta.permission && !auth.can(to.meta.permission)) return { name: 'access-denied' }
  return true
}

/** Connects the auth store to the API client and the router. Call once, after Pinia is installed. */
export function installAuth(router: Router): void {
  const auth = useAuthStore()

  setTokenProvider(() => auth.token)
  setUnauthorizedHandler(() => {
    auth.clear()
    const current = router.currentRoute.value
    if (!current.meta.public) {
      void router.replace({ name: 'login', query: { redirect: current.fullPath } })
    }
  })

  router.beforeEach(async (to) => {
    await auth.restore()
    return resolveAccess(to, auth)
  })
}
