/**
 * Appointment price rules (backend docs/payments-mpesa.md › Pricing rules).
 * The most specific active rule wins; "any doctor" bookings are priced at
 * department level. Editing a rule never changes existing appointments.
 */
import { requestData } from './client'

export type VisitTypeValue = 'new' | 'follow_up' | 'review'

export interface FeeRule {
  id: string
  label: string
  department: { slug: string; name: string } | null
  practitioner: { id: string; name: string } | null
  visit_type: VisitTypeValue | null
  amount: number
  is_active: boolean
  /** Higher = more specific (practitioner + visit type is the most specific). */
  specificity: number
  updated_at: string | null
}

export interface FeeRuleBody {
  label: string
  department?: string | null
  practitioner?: string | null
  visit_type?: VisitTypeValue | null
  amount: number
  is_active?: boolean
}

/** Active first, most specific first. Needs `billing.view`. */
export function listFeeRules(): Promise<FeeRule[]> {
  return requestData<FeeRule[]>('/appointment-fees')
}

/** Needs `settings.manage_payments`. 422 when an active rule already covers that combination. */
export function createFeeRule(body: FeeRuleBody): Promise<FeeRule> {
  return requestData<FeeRule>('/appointment-fees', { method: 'POST', body })
}

export function updateFeeRule(id: string, body: FeeRuleBody): Promise<FeeRule> {
  return requestData<FeeRule>(`/appointment-fees/${encodeURIComponent(id)}`, { method: 'PUT', body })
}

export async function deleteFeeRule(id: string): Promise<void> {
  await requestData<null>(`/appointment-fees/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
