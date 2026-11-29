/**
 * Visit bills and payments at the counter (backend docs/billing.md).
 * A payment always settles the whole balance. While an M-Pesa prompt is open
 * (up to 5 minutes) the bill can't be changed or paid another way (409).
 */
import { request, requestData, type Pagination } from './client'

export type BillStatus = 'open' | 'settled' | 'void' | (string & {})

export interface BillItem {
  id: string
  category: 'pharmacy' | 'lab' | 'consultation' | (string & {})
  description: string
  quantity: number
  unit_price: number
  amount: number
  paid: boolean
}

export interface BillPayment {
  id: string
  method: 'mpesa' | 'cash' | 'waiver' | (string & {})
  status: 'pending' | 'success' | 'failed' | 'cancelled' | 'timeout' | (string & {})
  amount: number
  mpesa_receipt: string | null
  reference: string | null
  result_desc: string | null
  paid_at: string | null
  created_at: string
}

export interface Bill {
  id: string
  bill_no: string
  status: BillStatus
  currency: string
  total: number
  paid: number
  waived: number
  balance: number
  patient?: { id: string; patient_no: string; full_name: string; phone: string | null }
  visit?: { id: string; visit_no: string; status: string }
  items?: BillItem[]
  payments?: BillPayment[]
  settled_at: string | null
  /** `pay_mpesa`, `pay_cash`, `waive`: only while there's a balance. */
  allowed_actions: string[]
}

export interface BillListParams {
  status?: BillStatus | ''
  /** Bill number, patient name, phone or patient number. */
  q?: string
  page?: number
  per_page?: number
}

/** Newest first. Needs `billing.view`. */
export async function listBills(params: BillListParams = {}, signal?: AbortSignal): Promise<{ data: Bill[]; pagination: Pagination | null }> {
  const q = new URLSearchParams()
  if (params.status) q.set('status', params.status)
  if (params.q) q.set('q', params.q)
  if (params.page) q.set('page', String(params.page))
  if (params.per_page) q.set('per_page', String(params.per_page))
  const text = q.toString()
  const result = await request<Bill[]>(`/bills${text ? `?${text}` : ''}`, { signal })
  return { data: result.data, pagination: result.meta.pagination ?? null }
}

const billPath = (id: string, suffix = '') => `/bills/${encodeURIComponent(id)}${suffix}`

export function getBill(id: string): Promise<Bill> {
  return requestData<Bill>(billPath(id))
}

/** 404 = "This visit has no charges yet." */
export function getVisitBill(visitId: string): Promise<Bill> {
  return requestData<Bill>(`/visits/${encodeURIComponent(visitId)}/bill`)
}

export interface PaymentResult {
  payment: BillPayment & { phone?: string | null }
  bill: Bill
}

/** STK push for the whole balance; poll the bill until it's settled. */
export function payBillMpesa(id: string, phone?: string): Promise<PaymentResult> {
  return requestData<PaymentResult>(billPath(id, '/payments/mpesa'), { method: 'POST', body: phone ? { phone } : {} })
}

export function payBillCash(id: string, reference?: string): Promise<PaymentResult> {
  return requestData<PaymentResult>(billPath(id, '/payments/cash'), { method: 'POST', body: reference ? { reference } : {} })
}

/** Needs `payments.waive`, and waivers switched on in the billing settings. */
export function waiveBill(id: string, reason: string): Promise<PaymentResult> {
  return requestData<PaymentResult>(billPath(id, '/payments/waive'), { method: 'POST', body: { reason } })
}

// ---------------------------------------------------------------- appointment fees

/** A payment as the ledger shows it (backend PaymentResource). */
export interface PaymentRecord {
  id: string
  method: 'mpesa' | 'cash' | 'waiver' | (string & {})
  status: 'pending' | 'success' | 'failed' | 'cancelled' | 'timeout' | (string & {})
  amount: number
  currency?: string
  phone?: string | null
  mpesa_receipt: string | null
  reference: string | null
  result_desc: string | null
  initiated_by?: { name: string } | null
  paid_at: string | null
  created_at: string | null
}

export interface AppointmentPaymentResult<A> {
  payment: PaymentRecord
  appointment: A
}

const feePath = (appointmentId: string, method: string) =>
  `/appointments/${encodeURIComponent(appointmentId)}/payments/${method}`

/** Appointment fee: STK push for the fee. Poll the appointment until it's paid. */
export function payAppointmentMpesa<A>(appointmentId: string, phone?: string): Promise<AppointmentPaymentResult<A>> {
  return requestData<AppointmentPaymentResult<A>>(feePath(appointmentId, 'mpesa'), { method: 'POST', body: phone ? { phone } : {} })
}

export function payAppointmentCash<A>(appointmentId: string, reference?: string): Promise<AppointmentPaymentResult<A>> {
  return requestData<AppointmentPaymentResult<A>>(feePath(appointmentId, 'cash'), { method: 'POST', body: reference ? { reference } : {} })
}

export function waiveAppointmentFee<A>(appointmentId: string, reason: string): Promise<AppointmentPaymentResult<A>> {
  return requestData<AppointmentPaymentResult<A>>(feePath(appointmentId, 'waive'), { method: 'POST', body: { reason } })
}
