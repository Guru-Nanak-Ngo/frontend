/** Roles and permissions (docs/api-contract.md → Roles and permissions). */
import { requestData } from './client'

export interface Role {
  name: string
  label: string
  description: string | null
  is_system: boolean
  users_count?: number
  permissions: string[]
}

export interface RoleMatrix {
  /** module → actions, e.g. { users: ['view', 'create'] }. Permission name = `${module}.${action}`. */
  modules: Record<string, string[]>
  roles: { name: string; label: string; permissions: string[] }[]
}

const rolePath = (name: string) => `/roles/${encodeURIComponent(name)}`

/** Needs `roles.view`. */
export function listRoles(): Promise<Role[]> {
  return requestData<Role[]>('/roles')
}

export function getRole(name: string): Promise<Role> {
  return requestData<Role>(rolePath(name))
}

export function getRoleMatrix(): Promise<RoleMatrix> {
  return requestData<RoleMatrix>('/roles/matrix')
}

/** Replaces all permissions of the role. Needs `roles.update`. */
export function updateRolePermissions(name: string, permissions: string[]): Promise<Role> {
  return requestData<Role>(`${rolePath(name)}/permissions`, { method: 'PUT', body: { permissions } })
}
