/**
 * Laboratory: test catalogue, orders, sample collection, results and the
 * wristband check (backend docs/lab.md). What a user may do next comes from
 * each order's `allowed_actions`.
 */
import { request, requestData, type Pagination } from './client'

export type LabPriority = 'stat' | 'urgent' | 'routine'
export type LabOrderStatus = 'ordered' | 'sample_collected' | 'in_progress' | 'completed' | 'cancelled' | (string & {})
export type LabItemStatus = 'pending' | 'collected' | 'resulted' | 'cancelled' | (string & {})
export type ResultFlag = 'normal' | 'low' | 'high' | 'critical_low' | 'critical_high' | 'abnormal' | (string & {})

export interface LabParameter {
  code: string
  name: string
  value_type: 'numeric' | 'choice' | 'text' | (string & {})
  unit: string | null
  reference_range: string | null
  choices: string[] | null
}

export interface LabTest {
  code: string
  name: string
  section: string | null
  specimen_type: string | null
  turnaround_minutes: number | null
  instructions: string | null
  parameters: LabParameter[]
}

export interface LabResult {
  parameter: string
  name: string
  value: string
  unit: string | null
  reference_range: string | null
  flag: ResultFlag
}

export interface LabOrderItem {
  id: string
  test: { code: string; name: string; specimen_type: string | null; section: string | null }
  status: LabItemStatus
  specimen_label: string | null
  resulted_at: string | null
  resulted_by: string | null
  result_notes: string | null
  has_abnormal: boolean
  has_critical: boolean
  results: LabResult[]
}

export interface LabOrder {
  id: string
  order_no: string
  status: LabOrderStatus
  priority: LabPriority
  clinical_notes: string | null
  patient?: { id: string; patient_no: string; full_name: string; gender: string | null; age: number | null }
  visit?: { id: string; visit_no: string; location: string | null } | null
  ordered_by?: string | null
  ordered_at: string
  collected_at: string | null
  collected_by?: string | null
  completed_at: string | null
  cancelled_at: string | null
  cancellation_reason: string | null
  has_abnormal?: boolean
  has_critical?: boolean
  items?: LabOrderItem[]
  allowed_actions: string[]
}

export function listLabTests(): Promise<LabTest[]> {
  return requestData<LabTest[]>('/lab-tests')
}

export interface LabOrderListParams {
  status?: string
  priority?: string
  date?: string
  q?: string
  page?: number
  per_page?: number
}

/** Without `status` the backend returns open orders only, STAT first. */
export async function listLabOrders(params: LabOrderListParams = {}): Promise<{ data: LabOrder[]; pagination: Pagination | null }> {
  const q = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') q.set(key, String(value))
  }
  const text = q.toString()
  const result = await request<LabOrder[]>(`/lab-orders${text ? `?${text}` : ''}`)
  return { data: result.data, pagination: (result.meta as { pagination?: Pagination }).pagination ?? null }
}

export function getLabOrder(id: string): Promise<LabOrder> {
  return requestData<LabOrder>(`/lab-orders/${encodeURIComponent(id)}`)
}

export interface CreateLabOrderBody {
  tests: string[]
  priority?: LabPriority
  clinical_notes?: string
  consultation_id?: string
}

/** Doctor: send the patient to the lab. 422 if the patient has no active visit. */
export function createLabOrder(visitId: string, body: CreateLabOrderBody): Promise<LabOrder> {
  return requestData<LabOrder>(`/visits/${encodeURIComponent(visitId)}/lab-orders`, { method: 'POST', body })
}

export async function listPatientLabOrders(patientId: string): Promise<LabOrder[]> {
  return (await request<LabOrder[]>(`/patients/${encodeURIComponent(patientId)}/lab-orders`)).data
}

export interface LabScanResult {
  /** true = right patient, false = wrong or untrusted wristband, null = identification only. */
  match: boolean | null
  tag: { code: string; status: string }
  patient: { id: string; patient_no: string; full_name: string; gender: string | null; date_of_birth: string | null; age: number | null } | null
  order: { id: string; order_no: string; status: string } | null
  open_orders: { id: string; order_no: string; priority: LabPriority; status: string; tests: { code: string; name: string; status: string; specimen_type: string | null }[] }[]
  alerts: { level: 'danger' | 'warning' | (string & {}); message: string }[]
}

/** Scan a wristband or card (QR or RFID). POST keeps the value out of URLs. 404 = unknown card. */
export function labScan(value: string, labOrderId?: string): Promise<LabScanResult> {
  return requestData<LabScanResult>('/lab/scan', { method: 'POST', body: labOrderId ? { value, lab_order_id: labOrderId } : { value } })
}

/** Collect samples; assigns specimen labels. `scan_value` makes the backend re-check the wristband. */
export function collectSamples(id: string, body: { items?: string[]; scan_value?: string }): Promise<LabOrder> {
  return requestData<LabOrder>(`/lab-orders/${encodeURIComponent(id)}/collect`, { method: 'POST', body })
}

/** Results for one test: parameter code → value. Returns the whole order. */
export function recordLabResults(itemId: string, results: Record<string, string>, notes?: string): Promise<LabOrder> {
  return requestData<LabOrder>(`/lab-order-items/${encodeURIComponent(itemId)}/results`, {
    method: 'POST',
    body: notes ? { results, notes } : { results },
  })
}

export function cancelLabOrder(id: string, reason: string): Promise<LabOrder> {
  return requestData<LabOrder>(`/lab-orders/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: { reason } })
}
