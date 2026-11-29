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

// ---------------------------------------------------------------- admin setup

export interface PractitionerDetail extends Practitioner {
  bio?: string | null
  user?: { id: string; name: string; email: string } | null
  schedules?: WeeklyWindow[]
}

export interface PractitionerBody {
  /** Staff user ULID, one profile per user (create only). */
  user_id?: string
  department?: string
  title?: string | null
  specialty?: string | null
  bio?: string | null
  accepts_online_booking?: boolean
  is_active?: boolean
}

const practitionerPath = (id: string) => `/practitioners/${encodeURIComponent(id)}`

export function getPractitioner(id: string): Promise<PractitionerDetail> {
  return requestData<PractitionerDetail>(practitionerPath(id))
}

/** Needs `departments.manage`. 422 for a non-staff user or a second profile. */
export function createPractitioner(body: PractitionerBody): Promise<PractitionerDetail> {
  return requestData<PractitionerDetail>('/practitioners', { method: 'POST', body })
}

export function updatePractitioner(id: string, body: PractitionerBody): Promise<PractitionerDetail> {
  return requestData<PractitionerDetail>(practitionerPath(id), { method: 'PUT', body })
}

export interface WeeklyWindow {
  id: string
  /** 0 = Sunday … 6 = Saturday. */
  day_of_week: number
  day_name: string
  start_time: string
  end_time: string
  slot_minutes: number | null
  capacity_per_slot: number
  effective_from: string | null
  effective_until: string | null
  is_active: boolean
}

export interface WindowBody {
  day_of_week: number
  start_time: string
  end_time: string
  slot_minutes?: number
  capacity_per_slot?: number
  effective_from?: string | null
  effective_until?: string | null
  is_active?: boolean
}

export function listSchedules(practitionerId: string): Promise<WeeklyWindow[]> {
  return requestData<WeeklyWindow[]>(`${practitionerPath(practitionerId)}/schedules`)
}

/** 422 `errors.start_time` when it overlaps another active window that day. */
export function createSchedule(practitionerId: string, body: WindowBody): Promise<WeeklyWindow> {
  return requestData<WeeklyWindow>(`${practitionerPath(practitionerId)}/schedules`, { method: 'POST', body })
}

export function updateSchedule(id: string, body: WindowBody): Promise<WeeklyWindow> {
  return requestData<WeeklyWindow>(`/schedules/${encodeURIComponent(id)}`, { method: 'PUT', body })
}

/** Booked appointments are not touched. */
export async function deleteSchedule(id: string): Promise<void> {
  await requestData<null>(`/schedules/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export interface ScheduleException {
  id: string
  date: string
  type: 'unavailable' | 'extra_hours' | (string & {})
  all_day: boolean
  start_time: string | null
  end_time: string | null
  reason: string | null
  hospital_wide: boolean
  practitioner?: { id: string; name: string } | null
}

export interface ExceptionBody {
  /** Leave out for a hospital-wide closure (`schedules.manage` only). */
  practitioner_id?: string
  date: string
  /** One exception per day in the range (max 1 year). */
  date_to?: string
  type: 'unavailable' | 'extra_hours'
  /** Leave both out for all day. Required for extra_hours. */
  start_time?: string
  end_time?: string
  reason?: string
}

export function listExceptions(params: { practitioner?: string; from?: string; to?: string } = {}): Promise<ScheduleException[]> {
  const q = new URLSearchParams()
  if (params.practitioner) q.set('practitioner', params.practitioner)
  if (params.from) q.set('from', params.from)
  if (params.to) q.set('to', params.to)
  const text = q.toString()
  return requestData<ScheduleException[]>(`/schedule-exceptions${text ? `?${text}` : ''}`)
}

/** Leave does not cancel existing appointments: reschedule them separately. */
export function createException(body: ExceptionBody): Promise<ScheduleException[]> {
  return requestData<ScheduleException[]>('/schedule-exceptions', { method: 'POST', body })
}

export async function deleteException(id: string): Promise<void> {
  await requestData<null>(`/schedule-exceptions/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
