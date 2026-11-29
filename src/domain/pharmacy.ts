/**
 * Prescribing and dispensing helpers (backend docs/pharmacy.md). Quantities
 * and dispensing rules are the backend's; these only shape forms and colours.
 */
import type { NewPrescriptionItem, PrescriptionStatus } from '@/api/pharmacy'
import type { StatusTone } from '@/domain/workflows'

/** Frequency codes the backend understands (it also parses words like "three times a day"). */
export const FREQUENCIES = ['od', 'bd', 'tds', 'qid', 'nocte', 'stat', 'weekly', 'prn'] as const

export const ROUTES = ['oral', 'topical', 'inhaled', 'iv', 'im', 'sc', 'rectal', 'eye', 'ear', 'nasal'] as const

export function prescriptionTone(status: PrescriptionStatus): StatusTone {
  if (status === 'dispensed') return 'success'
  if (status === 'partially_dispensed' || status === 'awaiting_payment') return 'warning'
  if (status === 'cancelled') return 'neutral'
  return 'warning'
}

export interface PrescribeRow {
  /** Catalogue code; empty for a free-text drug. */
  drug: string
  /** Shown for catalogue drugs; typed for free-text ones. */
  drug_name: string
  dose: string
  dose_units: string
  route: string
  frequency: string
  duration_days: string
  quantity: string
  instructions: string
}

export function emptyPrescribeRow(): PrescribeRow {
  return {
    drug: '',
    drug_name: '',
    dose: '',
    dose_units: '1',
    route: 'oral',
    frequency: '',
    duration_days: '',
    quantity: '',
    instructions: '',
  }
}

export type RowProblem = 'drug' | 'frequency' | 'duration' | 'quantity' | 'number'

const positiveInt = (value: string): number | null => {
  if (!value.trim()) return null
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : NaN
}

/** Problems per row (i18n-ready codes). Blank rows are ignored. */
export function validatePrescribeRows(rows: PrescribeRow[]): Record<number, RowProblem[]> {
  const problems: Record<number, RowProblem[]> = {}
  rows.forEach((row, i) => {
    if (isBlank(row)) return
    const list: RowProblem[] = []
    if (!row.drug && !row.drug_name.trim()) list.push('drug')
    if (!row.frequency.trim()) list.push('frequency')
    const days = positiveInt(row.duration_days)
    const qty = positiveInt(row.quantity)
    const units = positiveInt(row.dose_units)
    if (Number.isNaN(days) || Number.isNaN(qty) || Number.isNaN(units)) list.push('number')
    else if (days !== null && days > 365) list.push('duration')
    // prn and "no duration" need a quantity (the backend can't work it out).
    if (!Number.isNaN(qty) && qty === null && (row.frequency === 'prn' || days === null)) list.push('quantity')
    if (list.length) problems[i] = list
  })
  return problems
}

export function isBlank(row: PrescribeRow): boolean {
  return !row.drug && !row.drug_name.trim() && !row.dose.trim() && !row.frequency.trim() && !row.duration_days.trim() && !row.quantity.trim()
}

/** Item for POST /visits/{id}/prescriptions. */
export function rowToItem(row: PrescribeRow): NewPrescriptionItem {
  const item: NewPrescriptionItem = {}
  if (row.drug) item.drug = row.drug
  else item.drug_name = row.drug_name.trim()
  if (row.dose.trim()) item.dose = row.dose.trim()
  if (row.dose_units.trim()) item.dose_units = Number(row.dose_units)
  if (row.route.trim()) item.route = row.route.trim()
  if (row.frequency.trim()) item.frequency = row.frequency.trim()
  if (row.duration_days.trim()) item.duration_days = Number(row.duration_days)
  if (row.quantity.trim()) item.quantity = Number(row.quantity)
  if (row.instructions.trim()) item.instructions = row.instructions.trim()
  return item
}
