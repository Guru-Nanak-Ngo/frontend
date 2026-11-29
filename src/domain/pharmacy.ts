/**
 * Prescribing and dispensing helpers (backend docs/pharmacy.md). Quantities
 * and dispensing rules are the backend's; these only shape forms and colours.
 */
import type { Drug, DrugBody, NewPrescriptionItem, PrescriptionStatus, StockBody, StockReason } from '@/api/pharmacy'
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

// ---------------------------------------------------------------- catalogue

export interface DrugForm {
  code: string
  name: string
  generic_name: string
  form: string
  strength: string
  unit: string
  unit_price: string
  reorder_level: string
  /** Opening stock, when adding only. */
  stock_quantity: string
  is_active: boolean
}

export type DrugFormErrors = Partial<Record<keyof DrugForm, 'required' | 'code' | 'number' | 'tooLong'>>

export const DRUG_FORMS = ['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'cream', 'ointment', 'drops', 'inhaler', 'sachet', 'other'] as const

export function emptyDrugForm(): DrugForm {
  return { code: '', name: '', generic_name: '', form: 'tablet', strength: '', unit: 'tablet', unit_price: '', reorder_level: '', stock_quantity: '', is_active: true }
}

export function drugToForm(drug: Drug): DrugForm {
  return {
    code: drug.code,
    name: drug.name,
    generic_name: drug.generic_name ?? '',
    form: drug.form,
    strength: drug.strength ?? '',
    unit: drug.unit,
    unit_price: String(drug.unit_price),
    reorder_level: String(drug.reorder_level ?? ''),
    stock_quantity: '',
    is_active: drug.is_active,
  }
}

const nonNegative = (value: string, integer: boolean): boolean => {
  const n = Number(value)
  return value.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 1_000_000 && (!integer || Number.isInteger(n))
}

export function validateDrugForm(form: DrugForm, adding: boolean): DrugFormErrors {
  const errors: DrugFormErrors = {}
  if (adding) {
    if (!form.code.trim()) errors.code = 'required'
    else if (!/^[A-Za-z0-9_-]{1,30}$/.test(form.code.trim())) errors.code = 'code'
  }
  if (!form.name.trim()) errors.name = 'required'
  else if (form.name.trim().length > 150) errors.name = 'tooLong'
  if (!form.form.trim()) errors.form = 'required'
  if (!form.unit.trim()) errors.unit = 'required'
  if (!form.unit_price.trim()) errors.unit_price = 'required'
  else if (!nonNegative(form.unit_price, false)) errors.unit_price = 'number'
  if (form.reorder_level.trim() && !nonNegative(form.reorder_level, true)) errors.reorder_level = 'number'
  if (adding && form.stock_quantity.trim() && !nonNegative(form.stock_quantity, true)) errors.stock_quantity = 'number'
  return errors
}

export function formToDrugBody(form: DrugForm, adding: boolean): DrugBody {
  const body: DrugBody = {
    name: form.name.trim(),
    generic_name: form.generic_name.trim() || null,
    form: form.form.trim(),
    strength: form.strength.trim() || null,
    unit: form.unit.trim(),
    unit_price: Number(form.unit_price),
    is_active: form.is_active,
  }
  if (form.reorder_level.trim()) body.reorder_level = Number(form.reorder_level)
  if (adding) {
    body.code = form.code.trim().toUpperCase()
    if (form.stock_quantity.trim()) body.stock_quantity = Number(form.stock_quantity)
  }
  return body
}

export interface StockForm {
  reason: StockReason
  change: string
  note: string
  reference: string
}

export type StockFormErrors = Partial<Record<keyof StockForm, 'number' | 'positive' | 'noteRequired'>>

export function validateStockForm(form: StockForm): StockFormErrors {
  const errors: StockFormErrors = {}
  const n = Number(form.change)
  if (!form.change.trim() || !Number.isInteger(n) || n === 0) errors.change = 'number'
  else if (form.reason !== 'adjustment' && n < 0) errors.change = 'positive'
  if (form.reason === 'adjustment' && !form.note.trim()) errors.note = 'noteRequired'
  return errors
}

export function formToStockBody(form: StockForm): StockBody {
  return {
    change: Number(form.change),
    reason: form.reason,
    ...(form.note.trim() ? { note: form.note.trim() } : {}),
    ...(form.reference.trim() ? { reference: form.reference.trim() } : {}),
  }
}
