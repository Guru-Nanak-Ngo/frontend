/** Practitioners and open slots (backend docs/departments-schedules.md). */
import { requestData } from './client'

export interface Practitioner {
  id: string
  name: string
  title: string | null
  specialty: string | null
  accepts_online_booking: boolean
  is_active: boolean
  department: { slug: string; name: string } | null
}

export interface SlotPractitioner {
  id: string
  name: string
  remaining: number
}

export interface Slot {
  start: string
  end: string
  remaining: number
  practitioners?: SlotPractitioner[]
}

export interface AvailabilityDay {
  date: string
  slots: Slot[]
}

export interface Availability {
  timezone: string
  days: AvailabilityDay[]
}

/** Needs `departments.view`. Sorted by name by the backend. */
export function listPractitioners(department?: string, activeOnly = true): Promise<Practitioner[]> {
  const q = new URLSearchParams()
  if (department) q.set('department', department)
  if (activeOnly) q.set('active_only', '1')
  const text = q.toString()
  return requestData<Practitioner[]>(`/practitioners${text ? `?${text}` : ''}`)
}

export interface AvailabilityParams {
  /** Practitioner ULID, or leave empty and send `department` for "any doctor". */
  practitioner?: string
  department?: string
  date_from: string
  /** At most 31 days after `date_from`. */
  date_to?: string
}

/** Open slots only (remaining > 0); days without slots are left out. Needs `schedules.view`. */
export function getAvailability(params: AvailabilityParams, signal?: AbortSignal): Promise<Availability> {
  const q = new URLSearchParams()
  if (params.practitioner) q.set('practitioner', params.practitioner)
  else if (params.department) q.set('department', params.department)
  q.set('date_from', params.date_from)
  if (params.date_to) q.set('date_to', params.date_to)
  return requestData<Availability>(`/availability?${q.toString()}`, { signal })
}
