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
