/** Validation for the patient details step. The server re-validates everything. */
import { isKenyanPhone } from '@/domain/phone'

export type Gender = '' | 'male' | 'female' | 'other'

export interface DetailsForm {
  first_name: string
  last_name: string
  other_names: string
  gender: Gender
  date_of_birth: string
  phone: string
  email: string
  reason: string
  consent: boolean
}

export type DetailsField = keyof DetailsForm

/** Field → i18n key of the problem. */
export type DetailsErrors = Partial<Record<DetailsField, string>>

export function emptyDetails(): DetailsForm {
  return {
    first_name: '',
    last_name: '',
    other_names: '',
    gender: '',
    date_of_birth: '',
    phone: '',
    email: '',
    reason: '',
    consent: false,
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** `today` is the hospital's date as YYYY-MM-DD (see hospitalToday). */
export function validateDetails(form: DetailsForm, today: string): DetailsErrors {
  const errors: DetailsErrors = {}
  const required = 'publicBooking.errors.required'
  if (!form.first_name.trim()) errors.first_name = required
  else if (form.first_name.trim().length > 80) errors.first_name = 'publicBooking.errors.tooLong'
  if (!form.last_name.trim()) errors.last_name = required
  else if (form.last_name.trim().length > 80) errors.last_name = 'publicBooking.errors.tooLong'
  if (!form.date_of_birth) errors.date_of_birth = required
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date_of_birth)) errors.date_of_birth = 'publicBooking.errors.date'
  else if (form.date_of_birth > today) errors.date_of_birth = 'publicBooking.errors.dobFuture'
  if (!form.phone.trim()) errors.phone = required
  else if (!isKenyanPhone(form.phone)) errors.phone = 'publicBooking.errors.phone'
  if (form.email.trim() && !EMAIL.test(form.email.trim())) errors.email = 'publicBooking.errors.email'
  if (form.reason.length > 1000) errors.reason = 'publicBooking.errors.tooLong'
  if (!form.consent) errors.consent = 'publicBooking.errors.consent'
  return errors
}

export const DETAILS_FIELDS: readonly DetailsField[] = [
  'first_name',
  'last_name',
  'other_names',
  'gender',
  'date_of_birth',
  'phone',
  'email',
  'reason',
  'consent',
]
