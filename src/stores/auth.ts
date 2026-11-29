/**
 * Auth session. The token lives in memory and in sessionStorage (so a reload
 * keeps the session but closing the tab ends it). Never localStorage: these
 * are shared hospital workstations. Only the token is persisted; the user and
 * permissions are re-fetched from /auth/me.
 */
import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as authApi from '@/api/auth'
import { ApiError } from '@/api/client'
import type { User } from '@/api/auth'

export const TOKEN_STORAGE_KEY = 'hms.token'

/** Roles that never sign in to the staff web app (docs/roles.md). */
export const NON_WEB_ROLES: readonly string[] = ['patient', 'voice_agent', 'ai_agent']

function readToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

function writeToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_STORAGE_KEY, token)
    else sessionStorage.removeItem(TOKEN_STORAGE_KEY)
  } catch {
    // Storage unavailable: the session still works in memory.
  }
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(readToken())
  const user = ref<User | null>(null)
  const roles = ref<string[]>([])
  const permissions = ref<string[]>([])
  /**
   * Role picked on the landing page. Memory only, and never sent to the server.
   * It only labels the session: access comes from `roles` and `permissions`.
   */
  const chosenRole = ref<string | null>(null)

  let restoring: Promise<void> | null = null

  const isAuthenticated = computed(() => token.value !== null && user.value !== null)

  /** Staff may use the web app. Patient and service accounts (voice agent) may not. */
  const isWebUser = computed(() => roles.value.some((role) => !NON_WEB_ROLES.includes(role)))

  /** The chosen role, if the account really holds it. */
  const activeRole = computed(() => (chosenRole.value && roles.value.includes(chosenRole.value) ? chosenRole.value : null))
  /** True when a role was chosen that the account doesn't hold. */
  const chosenRoleMissing = computed(() => chosenRole.value !== null && !roles.value.includes(chosenRole.value))

  function can(permission: string): boolean {
    return permissions.value.includes(permission)
  }

  function setSession(session: authApi.Session): void {
    user.value = session.user
    roles.value = session.roles
    permissions.value = session.permissions
  }

  function clear(): void {
    token.value = null
    user.value = null
    roles.value = []
    permissions.value = []
    chosenRole.value = null
    restoring = null
    writeToken(null)
  }

  async function login(email: string, password: string, role: string | null = null): Promise<void> {
    const result = await authApi.login(email, password, authApi.deviceName())
    chosenRole.value = role
    token.value = result.token
    writeToken(result.token)
    setSession(result)
  }

  /**
   * Loads the user for a stored token. Runs once per page load.
   * A 401 clears the token. Other failures (e.g. network) keep the token but
   * leave the user signed out, so the login screen shows.
   */
  function restore(): Promise<void> {
    if (!token.value || user.value) return Promise.resolve()
    restoring ??= authApi
      .me()
      .then(setSession)
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.kind === 'unauthorized') clear()
      })
      .finally(() => {
        restoring = null
      })
    return restoring
  }

  /** Revokes the token on the server when possible, and always clears locally. */
  async function logout(): Promise<void> {
    try {
      if (token.value) await authApi.logout()
    } catch {
      // Already invalid or offline: the local session is cleared anyway.
    } finally {
      clear()
    }
  }

  /**
   * Signs out on every device, including this one. Unlike `logout`, a failure
   * is reported: the user must know if other devices may still be signed in.
   * The local session is cleared only once the server confirms.
   */
  async function logoutAll(): Promise<void> {
    await authApi.logoutAll()
    clear()
  }

  return {
    token,
    user,
    roles,
    permissions,
    chosenRole,
    activeRole,
    chosenRoleMissing,
    isAuthenticated,
    isWebUser,
    can,
    login,
    restore,
    logout,
    logoutAll,
    clear,
  }
})
