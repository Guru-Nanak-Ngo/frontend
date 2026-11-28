/**
 * Staff roles offered on the landing page (docs/roles.md). Choosing one only
 * labels sign-in and personalises the greeting: access always comes from the
 * account's real roles and permissions on the server.
 */
import { ROLE_KEYS, type RoleKey } from '@/api/auth'

export type StaffRoleKey = Exclude<RoleKey, 'patient'>

export interface StaffRoleInfo {
  key: StaffRoleKey
  /** Short code shown in the role badge (matches docs/roles.md). */
  code: string
  /** Groups the tiles on the landing page. */
  group: 'clinical' | 'support' | 'administration'
}

export const STAFF_ROLES: readonly StaffRoleInfo[] = [
  { key: 'receptionist', code: 'RE', group: 'support' },
  { key: 'nurse', code: 'NU', group: 'clinical' },
  { key: 'doctor', code: 'DR', group: 'clinical' },
  { key: 'lab_technician', code: 'LT', group: 'clinical' },
  { key: 'pharmacist', code: 'PH', group: 'clinical' },
  { key: 'accountant', code: 'AC', group: 'support' },
  { key: 'supervisor', code: 'SU', group: 'administration' },
  { key: 'hospital_admin', code: 'HA', group: 'administration' },
  { key: 'super_admin', code: 'SA', group: 'administration' },
]

export const ROLE_GROUPS = ['clinical', 'support', 'administration'] as const

/** Parses a `?role=` value. Only known staff roles are accepted. */
export function parseStaffRole(value: unknown): StaffRoleKey | null {
  if (typeof value !== 'string') return null
  return STAFF_ROLES.some((role) => role.key === value) ? (value as StaffRoleKey) : null
}

/** Every staff role from the agreed list appears exactly once. */
export function missingStaffRoles(): RoleKey[] {
  return ROLE_KEYS.filter((key) => key !== 'patient' && !STAFF_ROLES.some((role) => role.key === key))
}
