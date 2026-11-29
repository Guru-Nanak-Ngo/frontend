/**
 * Form checks for clinic setup (backend docs/departments-schedules.md and
 * payments-mpesa.md › Pricing rules). The server validates again; these give
 * instant feedback with the same limits. Errors are i18n keys under
 * `clinics.errors`.
 */

/** Display order Monday first; values are the backend's 0 = Sunday … 6 = Saturday. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0] as const

export type FieldErrors<T> = Partial<Record<keyof T, string>>

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

const intIn = (value: string, min: number, max: number): boolean => {
  const n = Number(value)
  return value.trim() !== '' && Number.isInteger(n) && n >= min && n <= max
}

export interface DepartmentForm {
  name: string
  slug: string
  description: string
  is_active: boolean
  is_public: boolean
  default_slot_minutes: string
  sort_order: string
}

export function emptyDepartmentForm(): DepartmentForm {
  return { name: '', slug: '', description: '', is_active: true, is_public: true, default_slot_minutes: '30', sort_order: '0' }
}

export function validateDepartment(form: DepartmentForm, creating: boolean): FieldErrors<DepartmentForm> {
  const errors: FieldErrors<DepartmentForm> = {}
  if (!form.name.trim()) errors.name = 'required'
  else if (form.name.trim().length > 100) errors.name = 'tooLong'
  if (creating && form.slug.trim() && !/^[a-z0-9_-]+$/.test(form.slug.trim())) errors.slug = 'slug'
  if (form.description.length > 1000) errors.description = 'tooLong'
  if (!intIn(form.default_slot_minutes, 5, 240)) errors.default_slot_minutes = 'slotMinutes'
  if (form.sort_order.trim() && !intIn(form.sort_order, -10000, 10000)) errors.sort_order = 'integer'
  return errors
}

export interface WindowForm {
  day_of_week: number
  start_time: string
  end_time: string
  slot_minutes: string
  capacity_per_slot: string
  effective_from: string
  effective_until: string
  is_active: boolean
}

export function emptyWindowForm(day = 1): WindowForm {
  return { day_of_week: day, start_time: '08:00', end_time: '13:00', slot_minutes: '', capacity_per_slot: '1', effective_from: '', effective_until: '', is_active: true }
}

export function validateWindow(form: WindowForm): FieldErrors<WindowForm> {
  const errors: FieldErrors<WindowForm> = {}
  if (!TIME.test(form.start_time)) errors.start_time = 'time'
  if (!TIME.test(form.end_time)) errors.end_time = 'time'
  else if (!errors.start_time && form.end_time <= form.start_time) errors.end_time = 'endAfterStart'
  if (form.slot_minutes.trim() && !intIn(form.slot_minutes, 5, 240)) errors.slot_minutes = 'slotMinutes'
  if (!intIn(form.capacity_per_slot, 1, 50)) errors.capacity_per_slot = 'capacity'
  if (form.effective_from && form.effective_until && form.effective_until < form.effective_from) errors.effective_until = 'dateOrder'
  return errors
}

export interface ExceptionForm {
  date: string
  date_to: string
  type: 'unavailable' | 'extra_hours'
  all_day: boolean
  start_time: string
  end_time: string
  reason: string
}

export function emptyExceptionForm(today: string): ExceptionForm {
  return { date: today, date_to: '', type: 'unavailable', all_day: true, start_time: '', end_time: '', reason: '' }
}

export function validateException(form: ExceptionForm, today: string): FieldErrors<ExceptionForm> {
  const errors: FieldErrors<ExceptionForm> = {}
  if (!DATE.test(form.date)) errors.date = 'required'
  else if (form.date < today) errors.date = 'past'
  if (form.date_to && form.date_to < form.date) errors.date_to = 'dateOrder'
  const timed = form.type === 'extra_hours' || !form.all_day
  if (timed) {
    if (!TIME.test(form.start_time)) errors.start_time = 'time'
    if (!TIME.test(form.end_time)) errors.end_time = 'time'
    else if (!errors.start_time && form.end_time <= form.start_time) errors.end_time = 'endAfterStart'
  }
  if (form.reason.length > 255) errors.reason = 'tooLong'
  return errors
}

export interface FeeForm {
  label: string
  department: string
  practitioner: string
  visit_type: '' | 'new' | 'follow_up' | 'review'
  amount: string
  is_active: boolean
}

export function emptyFeeForm(): FeeForm {
  return { label: '', department: '', practitioner: '', visit_type: '', amount: '', is_active: true }
}

export function validateFee(form: FeeForm): FieldErrors<FeeForm> {
  const errors: FieldErrors<FeeForm> = {}
  if (!form.label.trim()) errors.label = 'required'
  else if (form.label.trim().length > 100) errors.label = 'tooLong'
  const amount = Number(form.amount)
  if (form.amount.trim() === '' || !Number.isFinite(amount) || amount < 0 || amount > 1_000_000 || Math.round(amount * 100) !== amount * 100) {
    errors.amount = 'amount'
  }
  return errors
}

/** What a rule applies to, most specific first (for the list). */
export function feeScope(rule: { department: { name: string } | null; practitioner: { name: string } | null; visit_type: string | null }): string[] {
  return [rule.practitioner?.name, rule.department?.name, rule.visit_type].filter((v): v is string => Boolean(v))
}
