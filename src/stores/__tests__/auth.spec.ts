import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/client'
import type { LoginResult, Session } from '@/api/auth'
import { TOKEN_STORAGE_KEY, useAuthStore } from '../auth'

vi.mock('@/api/auth', () => ({
  login: vi.fn<typeof import('@/api/auth').login>(),
  me: vi.fn<typeof import('@/api/auth').me>(),
  logout: vi.fn<typeof import('@/api/auth').logout>(),
  logoutAll: vi.fn<typeof import('@/api/auth').logoutAll>(),
  deviceName: () => 'Test (web)',
}))

const authApi = await import('@/api/auth')

// Fictional staff account, matching the backend's demo data style.
const session: Session = {
  user: {
    id: '01TESTULID0000000000000000',
    name: 'Demo Receptionist',
    email: 'receptionist@gurunanak.test',
    phone: null,
    employee_no: null,
    status: 'active',
    last_login_at: null,
    created_at: null,
    updated_at: null,
  },
  roles: ['receptionist'],
  permissions: ['patients.view', 'appointments.create'],
}

const loginResult: LoginResult = { ...session, token: 'tok-1', token_type: 'Bearer', expires_at: null }

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    sessionStorage.clear()
    vi.mocked(authApi.login).mockReset()
    vi.mocked(authApi.me).mockReset()
    vi.mocked(authApi.logout).mockReset()
    vi.mocked(authApi.logoutAll).mockReset()
  })

  it('logs in, keeps the token in sessionStorage only, and exposes permissions', async () => {
    vi.mocked(authApi.login).mockResolvedValue(loginResult)
    // jsdom's storages share one prototype; spy on it to see every write.
    const setItem = vi.spyOn(Object.getPrototypeOf(sessionStorage) as Storage, 'setItem')
    const auth = useAuthStore()
    await auth.login('receptionist@gurunanak.test', 'password')

    // Every storage write went to sessionStorage, never localStorage.
    expect(setItem).toHaveBeenCalled()
    for (const target of setItem.mock.contexts) expect(target).toBe(sessionStorage)
    setItem.mockRestore()
    expect(authApi.login).toHaveBeenCalledWith('receptionist@gurunanak.test', 'password', 'Test (web)')
    expect(auth.isAuthenticated).toBe(true)
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('tok-1')
    expect(auth.can('patients.view')).toBe(true)
    expect(auth.can('prescriptions.create')).toBe(false)
  })

  it('treats a patient-only account as not a web user', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ ...loginResult, roles: ['patient'] })
    const auth = useAuthStore()
    await auth.login('patient@gurunanak.test', 'password')
    expect(auth.isWebUser).toBe(false)
  })

  it('treats the voice agent service account as not a web user', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ ...loginResult, roles: ['voice_agent'] })
    const auth = useAuthStore()
    await auth.login('voice.agent@gurunanak.test', 'password')
    expect(auth.isWebUser).toBe(false)
  })

  it('treats the AI booking agent service account as not a web user', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ ...loginResult, roles: ['ai_agent'] })
    const auth = useAuthStore()
    await auth.login('ai-agent@gurunanak.system', 'password')
    expect(auth.isWebUser).toBe(false)
  })

  it('a staff member who also has the patient role is a web user', async () => {
    vi.mocked(authApi.login).mockResolvedValue({ ...loginResult, roles: ['patient', 'nurse'] })
    const auth = useAuthStore()
    await auth.login('nurse@gurunanak.test', 'password')
    expect(auth.isWebUser).toBe(true)
  })

  it('restores the session from a stored token', async () => {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, 'tok-1')
    vi.mocked(authApi.me).mockResolvedValue(session)
    const auth = useAuthStore()
    await Promise.all([auth.restore(), auth.restore()])
    expect(authApi.me).toHaveBeenCalledOnce()
    expect(auth.isAuthenticated).toBe(true)
  })

  it('does not call /auth/me without a token', async () => {
    const auth = useAuthStore()
    await auth.restore()
    expect(authApi.me).not.toHaveBeenCalled()
    expect(auth.isAuthenticated).toBe(false)
  })

  it('clears an expired token on 401 during restore', async () => {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, 'old')
    vi.mocked(authApi.me).mockRejectedValue(new ApiError('unauthorized', 401))
    const auth = useAuthStore()
    await auth.restore()
    expect(auth.token).toBeNull()
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('keeps the token when restore fails for a network reason', async () => {
    sessionStorage.setItem(TOKEN_STORAGE_KEY, 'tok-1')
    vi.mocked(authApi.me).mockRejectedValue(new ApiError('network', null))
    const auth = useAuthStore()
    await auth.restore()
    expect(auth.token).toBe('tok-1')
    expect(auth.isAuthenticated).toBe(false)
  })

  it('clears the session on logout even if the server call fails', async () => {
    vi.mocked(authApi.login).mockResolvedValue(loginResult)
    vi.mocked(authApi.logout).mockRejectedValue(new ApiError('network', null))
    const auth = useAuthStore()
    await auth.login('receptionist@gurunanak.test', 'password')
    await auth.logout()
    expect(auth.isAuthenticated).toBe(false)
    expect(auth.permissions).toEqual([])
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('signs out everywhere and clears the session once the server confirms', async () => {
    vi.mocked(authApi.login).mockResolvedValue(loginResult)
    vi.mocked(authApi.logoutAll).mockResolvedValue()
    const auth = useAuthStore()
    await auth.login('receptionist@gurunanak.test', 'password')
    await auth.logoutAll()
    expect(authApi.logoutAll).toHaveBeenCalledOnce()
    expect(auth.isAuthenticated).toBe(false)
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull()
  })

  it('keeps the session and reports the error if signing out everywhere fails', async () => {
    vi.mocked(authApi.login).mockResolvedValue(loginResult)
    vi.mocked(authApi.logoutAll).mockRejectedValue(new ApiError('network', null))
    const auth = useAuthStore()
    await auth.login('receptionist@gurunanak.test', 'password')
    await expect(auth.logoutAll()).rejects.toMatchObject({ kind: 'network' })
    expect(auth.isAuthenticated).toBe(true)
  })

  it('remembers the chosen role only as a label, and flags one the account lacks', async () => {
    vi.mocked(authApi.login).mockResolvedValue(loginResult)
    const auth = useAuthStore()
    await auth.login('receptionist@gurunanak.test', 'password', 'receptionist')
    expect(auth.activeRole).toBe('receptionist')
    expect(auth.chosenRoleMissing).toBe(false)
    expect(sessionStorage.getItem(TOKEN_STORAGE_KEY)).toBe('tok-1')
    expect(JSON.stringify(sessionStorage)).not.toContain('receptionist')

    await auth.logout()
    await auth.login('receptionist@gurunanak.test', 'password', 'doctor')
    expect(auth.activeRole).toBeNull()
    expect(auth.chosenRoleMissing).toBe(true)
    expect(auth.can('patients.view')).toBe(true)
  })
})
