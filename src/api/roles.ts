/** Roles (docs/api-contract.md → Roles and permissions). Needs `roles.view`. */
import { requestData } from './client'

export interface Role {
  name: string
  label: string
  description: string | null
  is_system: boolean
  users_count?: number
  permissions: string[]
}

export function listRoles(): Promise<Role[]> {
  return requestData<Role[]>('/roles')
}
