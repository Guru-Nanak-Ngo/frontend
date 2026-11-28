/**
 * Patient tags / pass cards (backend docs/patient-tags.md; front-end mapping in
 * docs/api-contract.md → Pass cards). Card values are opaque: never parse them.
 * Scans are POSTs so a card value never appears in a URL.
 */
import { request, requestData, type Pagination } from './client'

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
  /** With patient_id: open an outpatient visit if none is active (walk-ins). Needs `visits.open`. */
  open_visit?: boolean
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

// ---------------------------------------------------------------- inventory

export interface TagPairing {
  patient: { id: string; patient_no: string; full_name: string }
  visit: { id: string; visit_no: string } | null
  assigned_at: string
  assigned_by: string | null
  released_at: string | null
  released_by: string | null
  release_reason: 'checkout' | 'manual' | 'replaced' | 'lost' | 'retired' | (string & {}) | null
}

/** A card as the inventory sees it. `qr_payload` is exactly what the QR must encode. */
export interface Tag {
  id: string
  code: string
  qr_payload: string
  rfid_uid: string | null
  has_rfid: boolean
  label: string | null
  status: TagStatus
  lost_at: string | null
  paired_to: TagPairing | null
  /** Only on GET /tags/{id}: every pairing, newest first. */
  history?: TagPairing[]
  created_at: string | null
}

export interface TagListParams {
  status?: TagStatus | ''
  /** Batch label, exact match. */
  label?: string
  /** Card number or RFID UID, in any format a scanner produces. */
  q?: string
  page?: number
  /** Up to 200. */
  per_page?: number
}

export interface TagList {
  data: Tag[]
  pagination: Pagination | null
  /** Totals per status across all cards, e.g. { available: 180, assigned: 17 }. */
  counts: Record<string, number>
}

export const MAX_BATCH = 200

export async function listTags(params: TagListParams = {}): Promise<TagList> {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') q.set(key, String(value))
  }
  const text = q.toString()
  const result = await request<Tag[]>(`/tags${text ? `?${text}` : ''}`)
  const meta = result.meta as { pagination?: Pagination; counts?: Record<string, number> }
  return { data: result.data, pagination: meta.pagination ?? null, counts: meta.counts ?? {} }
}

/** Card with its pairing history. */
export function getTag(id: string): Promise<Tag> {
  return requestData<Tag>(`/tags/${encodeURIComponent(id)}`)
}

/** Generate `count` (1–200) new QR cards with an optional batch label. Needs `tags.manage`. */
export function generateTags(count: number, label?: string): Promise<Tag[]> {
  return requestData<Tag[]>('/tags/batch', { method: 'POST', body: label ? { count, label } : { count } })
}

/** Register one card, e.g. an RFID card read by a USB reader. 422 if the chip is already registered. */
export function registerTag(body: { rfid_uid?: string; label?: string }): Promise<Tag> {
  return requestData<Tag>('/tags', { method: 'POST', body })
}

/** Change the batch label, or link (or remove with null) an RFID chip. */
export function updateTag(id: string, body: { label?: string | null; rfid_uid?: string | null }): Promise<Tag> {
  return requestData<Tag>(`/tags/${encodeURIComponent(id)}`, { method: 'PATCH', body })
}

/** Manual unpairing (e.g. a damaged band). Checkout normally does this. Needs `tags.assign`. */
export async function releaseTag(id: string, note?: string): Promise<void> {
  await request<null>(`/tags/${encodeURIComponent(id)}/release`, { method: 'POST', body: note ? { note } : {} })
}
