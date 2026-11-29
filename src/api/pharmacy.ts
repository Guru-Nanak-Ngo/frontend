/**
 * Pharmacy: drug catalogue and stock, prescriptions and dispensing
 * (backend docs/pharmacy.md). Buttons come from `allowed_actions`; when
 * dispensing is blocked, `dispense_blocked_reason` says why.
 */
import { request, requestData, type Pagination } from './client'

export interface Drug {
  code: string
  name: string
  generic_name: string | null
  form: string
  strength: string | null
  display_name: string
  unit: string
  unit_price: number
  stock_quantity: number
  reorder_level: number
  low_stock: boolean
  in_stock: boolean
  is_active: boolean
}

export interface DrugListParams {
  q?: string
  low_stock?: boolean
  include_inactive?: boolean
  page?: number
  per_page?: number
}

function query(params: Record<string, string | number | boolean | undefined>): string {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '' || value === false) continue
    q.set(key, value === true ? '1' : String(value))
  }
  const text = q.toString()
  return text ? `?${text}` : ''
}

const drugPath = (code: string, suffix = '') => `/drugs/${encodeURIComponent(code)}${suffix}`

/** Needs `pharmacy.view` or `prescriptions.create`. Sorted by name. */
export async function listDrugs(params: DrugListParams = {}, signal?: AbortSignal): Promise<{ data: Drug[]; pagination: Pagination | null }> {
  const result = await request<Drug[]>(`/drugs${query({ ...params })}`, { signal })
  return { data: result.data, pagination: result.meta.pagination ?? null }
}

export interface DrugBody {
  code?: string
  name: string
  generic_name?: string | null
  form: string
  strength?: string | null
  unit: string
  unit_price: number
  reorder_level?: number
  /** Opening stock, only when adding. */
  stock_quantity?: number
  is_active?: boolean
}

export function createDrug(body: DrugBody): Promise<Drug> {
  return requestData<Drug>('/drugs', { method: 'POST', body })
}

export function updateDrug(code: string, body: Partial<DrugBody>): Promise<Drug> {
  return requestData<Drug>(drugPath(code), { method: 'PATCH', body })
}

export type StockReason = 'restock' | 'return' | 'adjustment'

export interface StockBody {
  /** Positive for restock and return; positive or negative for adjustment. */
  change: number
  reason: StockReason
  /** Required for an adjustment. */
  note?: string
  reference?: string
}

export function adjustStock(code: string, body: StockBody): Promise<Drug> {
  return requestData<Drug>(drugPath(code, '/stock'), { method: 'POST', body })
}

export interface StockMovement {
  change: number
  balance_after: number
  reason: 'restock' | 'return' | 'adjustment' | 'dispense' | (string & {})
  reference: string | null
  note: string | null
  by: string | null
  at: string
}

export async function listMovements(code: string): Promise<StockMovement[]> {
  return (await request<StockMovement[]>(drugPath(code, '/movements'))).data
}

// ---------------------------------------------------------------- prescriptions

export type PrescriptionStatus = 'pending' | 'awaiting_payment' | 'dispensed' | 'partially_dispensed' | 'cancelled' | (string & {})
export type ItemStatus = 'pending' | 'dispensed' | 'not_dispensed' | 'cancelled' | (string & {})

export interface PrescriptionItem {
  id: string
  drug_name: string
  drug: Drug | null
  in_catalogue: boolean
  dose: string | null
  dose_units: number
  route: string | null
  frequency: string | null
  duration_days: number | null
  quantity: number | null
  instructions: string | null
  status: ItemStatus
  substitute: Drug | null
  charged_quantity: number | null
  unit_price: number | null
  quantity_dispensed: number | null
  pharmacist_note: string | null
}

export interface Prescription {
  id: string
  prescription_no: string
  status: PrescriptionStatus
  notes: string | null
  patient: { id: string; patient_no: string; full_name: string; gender: string | null; age: number | null; phone: string | null }
  visit: { id: string; visit_no: string } | null
  prescribed_by: string | null
  prescribed_at: string
  charged_at: string | null
  dispensed_at: string | null
  items: PrescriptionItem[]
  billing: { enabled: boolean; payment_timing: 'before_dispense' | 'at_checkout' | (string & {}); amount_due: number } | null
  dispense_blocked_reason: string | null
  allowed_actions: string[]
}

export interface PrescriptionListParams {
  /** Leave empty for the open queue (pending and awaiting payment). */
  status?: PrescriptionStatus | ''
  date?: string
  q?: string
  page?: number
  per_page?: number
}

/** Pharmacy queue: open prescriptions, oldest first. */
export async function listPrescriptions(
  params: PrescriptionListParams = {},
  signal?: AbortSignal,
): Promise<{ data: Prescription[]; pagination: Pagination | null }> {
  const result = await request<Prescription[]>(`/prescriptions${query({ ...params })}`, { signal })
  return { data: result.data, pagination: result.meta.pagination ?? null }
}

const rxPath = (id: string, suffix = '') => `/prescriptions/${encodeURIComponent(id)}${suffix}`

export function getPrescription(id: string): Promise<Prescription> {
  return requestData<Prescription>(rxPath(id))
}

export function listVisitPrescriptions(visitId: string): Promise<Prescription[]> {
  return requestData<Prescription[]>(`/visits/${encodeURIComponent(visitId)}/prescriptions`)
}

export function listPatientPrescriptions(patientId: string): Promise<Prescription[]> {
  return requestData<Prescription[]>(`/patients/${encodeURIComponent(patientId)}/prescriptions`)
}

export interface NewPrescriptionItem {
  /** Catalogue code, or leave out and send `drug_name` for a drug the hospital doesn't stock. */
  drug?: string
  drug_name?: string
  dose?: string
  dose_units?: number
  route?: string
  frequency?: string
  duration_days?: number
  /** Worked out by the backend when left out; required for prn or no duration. */
  quantity?: number
  instructions?: string
}

export interface NewPrescription {
  items: NewPrescriptionItem[]
  notes?: string
  consultation_id?: string
}

export function createPrescription(visitId: string, body: NewPrescription): Promise<Prescription> {
  return requestData<Prescription>(`/visits/${encodeURIComponent(visitId)}/prescriptions`, { method: 'POST', body })
}

export interface DraftItem {
  from_notes: Record<string, unknown>
  drug: Drug | null
  drug_name: string | null
  dose: string | null
  route: string | null
  frequency: string | null
  duration_days: number | null
  quantity: number | null
}

/** Prefill from the medications in the consultation notes. */
export function getPrescriptionDraft(consultationId: string): Promise<{ consultation_id: string; items: DraftItem[] }> {
  return requestData<{ consultation_id: string; items: DraftItem[] }>(
    `/consultations/${encodeURIComponent(consultationId)}/prescription-draft`,
  )
}

export interface PlanItem {
  id: string
  /** Substitute another catalogue drug. */
  drug?: string
  /** 0 = not given (marked not_dispensed). */
  quantity?: number
  note?: string
}

export interface ChargeResult {
  prescription: Prescription
  bill_id: string | null
}

/** Billing on: the plan's drugs become lines on the visit bill. */
export async function chargePrescription(id: string, items?: PlanItem[]): Promise<ChargeResult> {
  // The backend returns the prescription with `bill_id` alongside.
  const { bill_id, ...prescription } = await requestData<Prescription & { bill_id?: string | null }>(rxPath(id, '/charge'), {
    method: 'POST',
    body: items?.length ? { items } : {},
  })
  return { prescription, bill_id: bill_id ?? null }
}

/** After a charge the charged plan is dispensed and `items` is ignored by the backend. */
export function dispensePrescription(id: string, items?: PlanItem[]): Promise<Prescription> {
  return requestData<Prescription>(rxPath(id, '/dispense'), { method: 'POST', body: items?.length ? { items } : {} })
}

export function cancelPrescription(id: string, reason: string): Promise<Prescription> {
  return requestData<Prescription>(rxPath(id, '/cancel'), { method: 'POST', body: { reason } })
}
