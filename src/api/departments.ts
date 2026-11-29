/** Departments (backend docs/departments-schedules.md). Needs `departments.view`. */
import { requestData } from './client'

export interface Department {
  slug: string
  name: string
  description: string | null
  is_active: boolean
  is_public: boolean
  default_slot_minutes: number
  sort_order: number
  practitioners_count?: number
}

export function listDepartments(activeOnly = true): Promise<Department[]> {
  return requestData<Department[]>(`/departments${activeOnly ? '?active_only=1' : ''}`)
}

export interface DepartmentBody {
  name: string
  /** Optional on create (generated from the name); can't be changed later here. */
  slug?: string
  description?: string | null
  is_active?: boolean
  is_public?: boolean
  default_slot_minutes?: number
  sort_order?: number
}

const departmentPath = (slug: string) => `/departments/${encodeURIComponent(slug)}`

/** Needs `departments.manage`. */
export function createDepartment(body: DepartmentBody): Promise<Department> {
  return requestData<Department>('/departments', { method: 'POST', body })
}

export function updateDepartment(slug: string, body: Partial<DepartmentBody>): Promise<Department> {
  return requestData<Department>(departmentPath(slug), { method: 'PUT', body })
}

/** 422 while the department has practitioners: deactivate it instead. */
export async function deleteDepartment(slug: string): Promise<void> {
  await requestData<null>(departmentPath(slug), { method: 'DELETE' })
}
