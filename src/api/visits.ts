/**
 * Visits: open (walk-in, emergency, admission), list, check out (backend
 * docs/visits.md), and reception checkout by card scan
 * (docs/reception-checkout.md). Checkout releases every card on the visit.
 * Card values go in the body, never the URL.
 */
import { request, requestData, type Pagination } from './client'
import type { Visit } from './tags'

export type VisitType = 'outpatient' | 'inpatient' | 'emergency'

export interface VisitPatient {
  id: string
  patient_no: string
  full_name: string
  gender: string | null
  age: number | null
  phone: string | null
}

export interface VisitDetail extends Visit {
  patient?: VisitPatient
  appointment?: { id: string; reference: string; start_at: string; status: string } | null
  notes?: string | null
  opened_by?: { name: string } | null
  closed_by?: { name: string } | null
  checkout_reason?: string | null
  duration_minutes?: number | null
}

export interface OpenVisitBody {
  patient_id: string
  type: VisitType
  department?: string
  practitioner?: string
  /** Ward and bed for an admission, e.g. "Ward 3, Bed 12". */
  location?: string
  notes?: string
}

/**
 * 201 opens a visit. If the patient already has an active visit the backend
 * returns that one instead (200, no duplicate): compare its `type` to see.
 */
export function openVisit(body: OpenVisitBody): Promise<VisitDetail> {
  return requestData<VisitDetail>('/visits', { method: 'POST', body })
}

/** Change type, location (bed move) or notes. 422 once checked out. */
export function updateVisit(id: string, body: { type?: VisitType; location?: string | null; notes?: string | null }): Promise<VisitDetail> {
  return requestData<VisitDetail>(`/visits/${encodeURIComponent(id)}`, { method: 'PATCH', body })
}

export interface VisitListParams {
  status?: 'active' | 'checked_out' | ''
  type?: VisitType | ''
  department?: string
  /** Patient name, phone or number, or a visit number. */
  q?: string
  stale?: boolean
  page?: number
  per_page?: number
}

export async function listVisits(params: VisitListParams = {}, signal?: AbortSignal): Promise<{ data: VisitDetail[]; pagination: Pagination | null }> {
  const q = new URLSearchParams()
  if (params.status) q.set('status', params.status)
  if (params.type) q.set('type', params.type)
  if (params.department) q.set('department', params.department)
  if (params.q) q.set('q', params.q)
  if (params.stale) q.set('stale', '1')
  if (params.page) q.set('page', String(params.page))
  if (params.per_page) q.set('per_page', String(params.per_page))
  const text = q.toString()
  const result = await request<VisitDetail[]>(`/visits${text ? `?${text}` : ''}`, { signal })
  return { data: result.data, pagination: result.meta.pagination ?? null }
}

/** 422 when already checked out, or when an unpaid bill blocks checkout. */
export function checkoutVisit(id: string, reason?: string): Promise<VisitDetail> {
  return requestData<VisitDetail>(`/visits/${encodeURIComponent(id)}/checkout`, {
    method: 'POST',
    body: reason ? { reason } : {},
  })
}

export interface CheckoutBlocker {
  code: 'unpaid_bill' | (string & {})
  /** English, from the backend. */
  message: string
  bill_id?: string
  amount?: number
}

export interface CheckoutWarning {
  code: 'open_prescription' | 'open_lab_order' | 'consultation_open' | (string & {})
  message: string
  reference?: string
}

export interface CheckoutPreview {
  patient: VisitPatient
  visit: VisitDetail
  cards: { code: string; status: string; has_rfid: boolean }[]
  can_checkout: boolean
  blockers: CheckoutBlocker[]
  warnings: CheckoutWarning[]
  checklist: {
    bill: { id: string; bill_no: string; total: number; balance: number; status: string } | null
    open_prescriptions: string[]
    open_lab_orders: string[]
    consultation_completed: boolean
  }
}

export interface CheckoutDone {
  checked_out: true
  visit: VisitDetail
  released_cards: { code: string; status: string; has_rfid: boolean }[]
  warnings: CheckoutWarning[]
}

/** Preview: changes nothing. 404 unknown card; 422 blank, lost or retired card. */
export function previewCheckoutScan(value: string): Promise<CheckoutPreview> {
  return requestData<CheckoutPreview>('/visits/checkout/scan', { method: 'POST', body: { value } })
}

/** Checks out and releases the cards. Re-checks live data: 422 if a bill appeared since the preview. */
export function confirmCheckoutScan(value: string, reason?: string): Promise<CheckoutDone> {
  return requestData<CheckoutDone>('/visits/checkout/scan', {
    method: 'POST',
    body: reason ? { value, confirm: true, reason } : { value, confirm: true },
  })
}
