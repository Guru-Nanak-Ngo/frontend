/**
 * Auth endpoints (docs/api-contract.md → Auth). Only documented fields are typed.
 */
import { request, requestData } from './client'

/** The ten agreed role keys (docs/roles.md). The server may also return custom roles. */
export const ROLE_KEYS = [
  'super_admin',
  'hospital_admin',
  'supervisor',
  'receptionist',
  'nurse',
  'doctor',
  'lab_technician',
  'pharmacist',
  'accountant',
  'patient',
] as const

export type RoleKey = (typeof ROLE_KEYS)[number]

export type UserStatus = 'active' | 'suspended'

export interface User {
  id: string
  name: string
  email: string
  phone: string | null
  employee_no: string | null
  status: UserStatus
  roles?: string[]
  last_login_at: string | null
  created_at: string | null
  updated_at: string | null
}

export interface Session {
  user: User
  roles: string[]
  permissions: string[]
}

export interface LoginResult extends Session {
  token: string
  token_type: 'Bearer'
  expires_at: string | null
}

export function login(email: string, password: string, deviceName: string): Promise<LoginResult> {
  return requestData<LoginResult>('/auth/login', {
    method: 'POST',
    body: { email, password, device_name: deviceName },
  })
}

export function me(): Promise<Session> {
  return requestData<Session>('/auth/me')
}

export async function logout(): Promise<void> {
  await request<null>('/auth/logout', { method: 'POST' })
}

/** Keeps this session; the backend signs out every other device. */
export async function changePassword(
  currentPassword: string,
  password: string,
  passwordConfirmation: string,
): Promise<void> {
  await request<null>('/auth/change-password', {
    method: 'POST',
    body: { current_password: currentPassword, password, password_confirmation: passwordConfirmation },
  })
}

/** Revokes every token of the user, including this one. */
export async function logoutAll(): Promise<void> {
  await request<null>('/auth/logout-all', { method: 'POST' })
}

/**
 * Label for the token, shown in the staff member's session list.
 * Browser name only: nothing that identifies a person or a patient.
 */
export function deviceName(userAgent: string = navigator.userAgent): string {
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Firefox\//.test(userAgent)
      ? 'Firefox'
      : /Chrome\//.test(userAgent)
        ? 'Chrome'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Browser'
  return `${browser} (web)`
}
