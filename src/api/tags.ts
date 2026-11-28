/**
 * Patient tags / pass cards (backend docs/patient-tags.md; front-end mapping in
 * docs/api-contract.md → Pass cards). Card values are opaque: never parse them.
 * Scans are POSTs so a card value never appears in a URL.
 */
import { request, requestData } from './client'

export type TagStatus = 'available' | 'assigned' | 'lost' | 'retired' | (string & {})

export interface TagSummary {
  id: string
  code: string
  status: TagStatus
  has_rfid: boolean
}

export interface ScanPatient {
  id: string
  patient_no: string
  full_name: string
  gender: string | null
  date_of_birth: string | null
  age: number | null
  phone: string | null
}

export interface Visit {
  id: string
  visit_no: string
  type: 'outpatient' | 'inpatient' | 'emergency' | (string & {})
  status: 'active' | 'checked_out' | (string & {})
  location: string | null
  department: { slug: string; name: string } | null
  practitioner: { id: string; name: string } | null
  opened_at: string | null
  closed_at: string | null
  active_tags: { id: string; code: string; has_rfid: boolean }[]
  allowed_actions: string[]
}

export interface ScanAppointment {
  id: string
  reference: string
  start_at: string
  status: { value: string; label: string }
  department: string
  practitioner: string
  queue_number: number | null
}

export interface ScanResult {
  tag: TagSummary
  /** Only present when the tag is assigned to an active visit. */
  patient: ScanPatient | null
  visit: Visit | null
  appointments_today: ScanAppointment[]
  alerts: { level: 'info' | 'danger' | (string & {}); message: string }[]
}

/** Identify a card. 404 = not a registered card. The backend audits the scan, with `purpose`. */
export function scanTag(value: string, purpose?: string): Promise<ScanResult> {
  return requestData<ScanResult>('/tags/scan', { method: 'POST', body: purpose ? { value, purpose } : { value } })
}

export interface PairBody {
  value: string
  patient_id?: string
  visit_id?: string
  /** Swap the patient's current card for this one. */
  replace?: boolean
}

/** Link a card to the patient's active visit. 409 if the card or patient is already paired. */
export function pairTag(body: PairBody): Promise<TagSummary> {
  return requestData<TagSummary>('/tags/pair', { method: 'POST', body })
}

/** Void a card as lost (releases any pairing). */
export async function markTagLost(id: string, note: string): Promise<void> {
  await request<null>(`/tags/${encodeURIComponent(id)}/lost`, { method: 'POST', body: { note } })
}

/** Void a card as damaged / out of use. Needs `tags.manage`. */
export async function retireTag(id: string, note: string): Promise<void> {
  await request<null>(`/tags/${encodeURIComponent(id)}/retire`, { method: 'POST', body: { note } })
}

/** A patient's visits, newest first (active visit and its cards). Needs `visits.view`. */
export async function listPatientVisits(patientId: string): Promise<Visit[]> {
  return (await request<Visit[]>(`/patients/${encodeURIComponent(patientId)}/visits`)).data
}
