/**
 * Appointments (docs/api-contract.md → Appointments, backend docs/appointments.md).
 * Buttons come from `allowed_actions`; the server checks every action.
 */
import type { PaymentRecord } from './billing'
import { request, requestData, type Pagination } from './client'
import { APPOINTMENT_ACTIONS } from '@/domain/appointments'

export interface AppointmentPatient {
  id: string
  patient_no: string
  full_name: string
  phone: string
  gender: string | null
  age: number | null
  /** `provisional` for patients created by a booking until reception registers them. */
  registration_status?: 'provisional' | 'registered' | (string & {})
}

export interface TimelineEntry {
  event: string
  from: string | null
  to: string
  actor: { name: string } | null
  actor_type: 'staff' | 'patient' | 'system'
  reason: string | null
  meta: Record<string, unknown> | null
  at: string
}

export interface Appointment {
  id: string
  reference: string
  status: { value: string; label: string }
  start_at: string
  end_at: string
  visit_type: { value: string; label: string }
  reason: string | null
  staff_notes?: string | null
  channel: string
  queue_number: number | null
  patient?: AppointmentPatient
  department?: { slug: string; name: string }
  practitioner?: { id: string; name: string }
  fee: { amount: number; currency: string; payment_status: string; payment_due_at: string | null }
  reschedule_count: number
  cancellation_reason: string | null
  rejection_reason: string | null
  checked_in_at: string | null
  started_at: string | null
  completed_at: string | null
  allowed_actions: string[]
  timeline?: TimelineEntry[]
  /** On GET /appointments/{id}: the fee's payment history. */
  payments?: PaymentRecord[]
  created_at: string | null
}

export interface QueueSummary {
  id: string
  reference: string
  queue_number: number | null
  patient: string
  start_at: string
  checked_in_at: string | null
}

export interface BoardColumn {
  practitioner: { id: string; name: string }
  counts: Record<string, number>
  now_serving: QueueSummary | null
  queue: QueueSummary[]
  appointments: Appointment[]
}

export interface Board {
  date: string
  totals: Record<string, number>
  practitioners: BoardColumn[]
}

function query(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value) q.set(key, value)
  const text = q.toString()
  return text ? `?${text}` : ''
}

const appointmentPath = (id: string) => `/appointments/${encodeURIComponent(id)}`

/** One day's reception board. Rejected and expired bookings are left out by the backend. */
export function getBoard(date: string, department?: string, signal?: AbortSignal): Promise<Board> {
  return requestData<Board>(`/appointments/board${query({ date, department })}`, { signal })
}

export interface AppointmentListParams {
  /** One or more, comma separated, e.g. `pending` or `pending,approved`. */
  status?: string
  from?: string
  to?: string
  date?: string
  department?: string
  /** `staff` | `walk_in` | `public_web` | `patient_app` | `ai_agent`. */
  channel?: string
  /** Booking reference, patient name, phone or patient number. */
  q?: string
  direction?: 'asc' | 'desc'
  page?: number
  /** Up to 100. */
  per_page?: number
}

/** Appointments list, sorted by start time. The approval queue is `status=pending&from=today`. */
export async function listAppointments(
  params: AppointmentListParams = {},
  signal?: AbortSignal,
): Promise<{ data: Appointment[]; pagination: Pagination | null }> {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== '') q.set(key, String(value))
  const text = q.toString()
  const result = await request<Appointment[]>(`/appointments${text ? `?${text}` : ''}`, { signal })
  return { data: result.data, pagination: result.meta.pagination ?? null }
}

export function getAppointment(id: string): Promise<Appointment> {
  return requestData<Appointment>(appointmentPath(id))
}

export interface BookingBody {
  patient_id: string
  /** A practitioner ULID, or leave out and send `department` ("any doctor"). */
  practitioner?: string
  department?: string
  /** Exact slot start from /availability. */
  start_at: string
  visit_type?: 'new' | 'follow_up' | 'review'
  reason?: string
  staff_notes?: string
  walk_in?: boolean
}

/** 409 if the slot was just taken or the patient already has an appointment then. */
export function createAppointment(body: BookingBody): Promise<Appointment> {
  return requestData<Appointment>('/appointments', { method: 'POST', body })
}

export interface RescheduleBody {
  /** New slot start (future), from /availability. */
  start_at: string
  practitioner?: string
  reason?: string
}

export function rescheduleAppointment(id: string, body: RescheduleBody): Promise<Appointment> {
  return requestData<Appointment>(`${appointmentPath(id)}/reschedule`, { method: 'POST', body })
}

export interface ActionInput {
  reason?: string
  note?: string
}

/** Runs an action from `allowed_actions`. Returns the updated appointment (with timeline). */
export function runAppointmentAction(id: string, action: string, input: ActionInput = {}): Promise<Appointment> {
  const spec = APPOINTMENT_ACTIONS[action]
  if (!spec || spec.needsSlot) throw new Error(`Unsupported appointment action: ${action}`)
  const body: Record<string, string> = {}
  if (spec.needsReason && input.reason) body.reason = input.reason
  if (spec.allowsNote && input.note) body.note = input.note
  return requestData<Appointment>(`${appointmentPath(id)}/${spec.endpoint}`, { method: 'POST', body })
}
