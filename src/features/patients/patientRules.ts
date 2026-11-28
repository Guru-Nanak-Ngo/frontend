/**
 * Patient form rules, mirroring the backend's StorePatientRequest so staff see
 * problems before sending. The server still validates everything.
 */
import { ApiError } from '@/api/client'
import type { Gender, Patient, PatientBody, RegistrationSource } from '@/api/patients'
import { isKenyanPhone, normalizeKenyanPhone } from '@/domain/phone'

export interface PatientForm {
  first_name: string
  last_name: string
  other_names: string
  gender: Gender | ''
  date_of_birth: string
  phone: string
  email: string
  national_id: string
  address: string
  next_of_kin_name: string
  next_of_kin_phone: string
  next_of_kin_relationship: string
  source: RegistrationSource
}

export type PatientField = keyof PatientForm
/** Field → i18n key. */
export type PatientFormErrors = Partial<Record<PatientField, string>>

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function emptyPatientForm(): PatientForm {
  return {
    first_name: '',
    last_name: '',
    other_names: '',
    gender: '',
    date_of_birth: '',
    phone: '',
    email: '',
    national_id: '',
    address: '',
    next_of_kin_name: '',
    next_of_kin_phone: '',
    next_of_kin_relationship: '',
    source: 'staff',
  }
}

export function formFromPatient(patient: Patient): PatientForm {
  return {
    first_name: patient.first_name,
    last_name: patient.last_name,
    other_names: patient.other_names ?? '',
    gender: patient.gender ?? '',
    date_of_birth: patient.date_of_birth ?? '',
    phone: patient.phone,
    email: patient.email ?? '',
    national_id: patient.national_id ?? '',
    address: patient.address ?? '',
    next_of_kin_name: patient.next_of_kin.name ?? '',
    next_of_kin_phone: patient.next_of_kin.phone ?? '',
    next_of_kin_relationship: patient.next_of_kin.relationship ?? '',
    source: 'staff',
  }
}

/** Today's date as YYYY-MM-DD in local time (Nairobi on hospital PCs). */
export function todayIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function tooLong(value: string, max: number): boolean {
  return value.trim().length > max
}

export function validatePatientForm(form: PatientForm, today: string = todayIso()): PatientFormErrors {
  const errors: PatientFormErrors = {}

  if (!form.first_name.trim()) errors.first_name = 'patients.validation.firstNameRequired'
  else if (tooLong(form.first_name, 80)) errors.first_name = 'patients.validation.tooLong'

  if (!form.last_name.trim()) errors.last_name = 'patients.validation.lastNameRequired'
  else if (tooLong(form.last_name, 80)) errors.last_name = 'patients.validation.tooLong'

  if (tooLong(form.other_names, 120)) errors.other_names = 'patients.validation.tooLong'

  if (form.date_of_birth) {
    if (form.date_of_birth > today) errors.date_of_birth = 'patients.validation.dobFuture'
    else if (form.date_of_birth <= '1900-01-01') errors.date_of_birth = 'patients.validation.dobTooOld'
  }

  if (!form.phone.trim()) errors.phone = 'patients.validation.phoneRequired'
  else if (!isKenyanPhone(form.phone)) errors.phone = 'patients.validation.phoneInvalid'

  if (form.email.trim() && (!EMAIL_PATTERN.test(form.email.trim()) || tooLong(form.email, 255))) {
    errors.email = 'patients.validation.emailInvalid'
  }
  if (tooLong(form.national_id, 30)) errors.national_id = 'patients.validation.tooLong'
  if (tooLong(form.address, 500)) errors.address = 'patients.validation.tooLong'
  if (tooLong(form.next_of_kin_name, 150)) errors.next_of_kin_name = 'patients.validation.tooLong'
  if (form.next_of_kin_phone.trim() && !isKenyanPhone(form.next_of_kin_phone)) {
    errors.next_of_kin_phone = 'patients.validation.phoneInvalid'
  }
  if (tooLong(form.next_of_kin_relationship, 50)) errors.next_of_kin_relationship = 'patients.validation.tooLong'

  return errors
}

function optional(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function phoneOrNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : (normalizeKenyanPhone(trimmed) ?? trimmed)
}

/** Every field, normalised. Phones are sent in the backend's storage format. */
function fullBody(form: PatientForm): Required<Omit<PatientBody, 'source'>> {
  return {
    first_name: form.first_name.trim(),
    last_name: form.last_name.trim(),
    other_names: optional(form.other_names),
    gender: form.gender || null,
    date_of_birth: form.date_of_birth || null,
    phone: phoneOrNull(form.phone) ?? '',
    email: optional(form.email),
    national_id: optional(form.national_id),
    address: optional(form.address),
    next_of_kin_name: optional(form.next_of_kin_name),
    next_of_kin_phone: phoneOrNull(form.next_of_kin_phone),
    next_of_kin_relationship: optional(form.next_of_kin_relationship),
  }
}

export function buildCreateBody(form: PatientForm): PatientBody {
  const body: PatientBody = { source: form.source }
  for (const [key, value] of Object.entries(fullBody(form))) {
    if (value !== null && value !== '') (body as Record<string, unknown>)[key] = value
  }
  return body
}

/** Only the fields that changed, compared with the stored patient. */
export function buildUpdateBody(original: Patient, form: PatientForm): PatientBody {
  const before = fullBody(formFromPatient(original))
  const after = fullBody(form)
  const body: PatientBody = {}
  for (const key of Object.keys(after) as (keyof typeof after)[]) {
    if (after[key] !== before[key]) (body as Record<string, unknown>)[key] = after[key]
  }
  return body
}

export function isPatientFormDirty(initial: PatientForm, current: PatientForm): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current)
}

export interface DuplicatePointer {
  id: string
  patientNo: string | null
}

/** The existing record from a 409 duplicate response, if that's what the error is. */
export function duplicateFromError(err: unknown): DuplicatePointer | null {
  if (!(err instanceof ApiError) || err.kind !== 'conflict') return null
  const id = err.fieldErrors.existing_patient_id?.[0]
  return id ? { id, patientNo: err.fieldErrors.existing_patient_no?.[0] ?? null } : null
}

/** Server 422 field errors mapped onto form fields (English server text, Q6). */
export function patientServerErrors(fieldErrors: Record<string, string[]>): Partial<Record<PatientField, string>> {
  const fields = Object.keys(emptyPatientForm()) as PatientField[]
  const result: Partial<Record<PatientField, string>> = {}
  for (const field of fields) {
    const message = fieldErrors[field]?.[0]
    if (message) result[field] = message
  }
  return result
}
