/**
 * KYC rules for registration, mirroring backend RegisterPatientRequest
 * (docs/registration.md). The server still validates everything.
 */
import type { IdentificationType, MaritalStatus, Patient } from '@/api/patients'
import type { RegisterBody, ShaMember } from '@/api/registration'
import { isKenyanPhone, normalizeKenyanPhone } from '@/domain/phone'
import { todayIso } from '@/features/patients/patientRules'

/** Backend default (`registration.adult_age`); adults must give an ID for manual KYC. */
export const ADULT_AGE = 18

export interface KycForm {
  first_name: string
  last_name: string
  other_names: string
  gender: string
  date_of_birth: string
  identification_type: IdentificationType | ''
  identification_number: string
  phone: string
  email: string
  nationality: string
  address: string
  county: string
  sub_county: string
  occupation: string
  marital_status: MaritalStatus | ''
  next_of_kin_name: string
  next_of_kin_phone: string
  next_of_kin_relationship: string
}

export type KycField = keyof KycForm
export type KycErrors = Partial<Record<KycField, string>>

/** Prefill from the provisional record (data the patient gave when booking). */
export function kycFromPatient(patient: Patient): KycForm {
  return {
    first_name: patient.first_name ?? '',
    last_name: patient.last_name ?? '',
    other_names: patient.other_names ?? '',
    gender: patient.gender ?? '',
    date_of_birth: patient.date_of_birth ?? '',
    identification_type: patient.identification?.type ?? '',
    identification_number: patient.identification?.number ?? '',
    phone: patient.phone ?? '',
    email: patient.email ?? '',
    nationality: patient.nationality ?? 'KE',
    address: patient.address ?? '',
    county: patient.county ?? '',
    sub_county: patient.sub_county ?? '',
    occupation: patient.occupation ?? '',
    marital_status: patient.marital_status ?? '',
    next_of_kin_name: patient.next_of_kin?.name ?? '',
    next_of_kin_phone: patient.next_of_kin?.phone ?? '',
    next_of_kin_relationship: patient.next_of_kin?.relationship ?? '',
  }
}

/** Age in whole years on `today` (both YYYY-MM-DD). */
export function ageOn(dateOfBirth: string, today: string = todayIso()): number | null {
  const birth = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth)
  const now = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today)
  if (!birth || !now) return null
  let age = Number(now[1]) - Number(birth[1])
  if (now[2]! + now[3]! < birth[2]! + birth[3]!) age--
  return age
}

export function needsIdentification(dateOfBirth: string, today?: string): boolean {
  const age = ageOn(dateOfBirth, today)
  return age === null || age >= ADULT_AGE
}

/**
 * Manual KYC: names, sex, DOB, ID (adults), phone, county and next of kin
 * are required. With SHA, identity comes from SHA and only next of kin is required.
 */
export function validateKyc(form: KycForm, method: 'manual' | 'sha', today: string = todayIso()): KycErrors {
  const errors: KycErrors = {}
  if (method === 'manual') {
    if (!form.first_name.trim()) errors.first_name = 'patients.validation.firstNameRequired'
    if (!form.last_name.trim()) errors.last_name = 'patients.validation.lastNameRequired'
    if (!form.gender) errors.gender = 'registration.validation.genderRequired'
    if (!form.date_of_birth) errors.date_of_birth = 'registration.validation.dobRequired'
    else if (form.date_of_birth > today) errors.date_of_birth = 'patients.validation.dobFuture'
    if (form.date_of_birth && needsIdentification(form.date_of_birth, today)) {
      if (!form.identification_type) errors.identification_type = 'registration.validation.idTypeRequired'
      if (!form.identification_number.trim()) errors.identification_number = 'registration.validation.idRequiredAdult'
    }
    if (!form.phone.trim()) errors.phone = 'patients.validation.phoneRequired'
    else if (!isKenyanPhone(form.phone)) errors.phone = 'patients.validation.phoneInvalid'
    if (!form.county.trim()) errors.county = 'registration.validation.countyRequired'
  } else if (form.phone.trim() && !isKenyanPhone(form.phone)) {
    errors.phone = 'patients.validation.phoneInvalid'
  }
  if (!form.next_of_kin_name.trim()) errors.next_of_kin_name = 'registration.validation.kinNameRequired'
  if (!form.next_of_kin_phone.trim()) errors.next_of_kin_phone = 'registration.validation.kinPhoneRequired'
  else if (!isKenyanPhone(form.next_of_kin_phone)) errors.next_of_kin_phone = 'patients.validation.phoneInvalid'
  return errors
}

function put(body: Record<string, unknown>, key: string, value: string): void {
  const trimmed = value.trim()
  if (trimmed) body[key] = trimmed
}

export function buildRegisterBody(form: KycForm, method: 'manual' | 'sha', shaRequestId?: string): RegisterBody {
  const body: Record<string, unknown> = { method }
  if (method === 'sha') body.sha_request_id = shaRequestId
  if (method === 'manual') {
    for (const key of ['first_name', 'last_name', 'other_names', 'gender', 'date_of_birth', 'county', 'sub_county'] as const) {
      put(body, key, form[key])
    }
    if (form.identification_type && form.identification_number.trim()) {
      body.identification_type = form.identification_type
      put(body, 'identification_number', form.identification_number)
    }
  }
  const phone = form.phone.trim()
  if (phone) body.phone = normalizeKenyanPhone(phone) ?? phone
  for (const key of ['email', 'nationality', 'address', 'occupation', 'next_of_kin_name', 'next_of_kin_relationship'] as const) {
    put(body, key, form[key])
  }
  if (form.marital_status) body.marital_status = form.marital_status
  body.next_of_kin_phone = normalizeKenyanPhone(form.next_of_kin_phone) ?? form.next_of_kin_phone.trim()
  return body as unknown as RegisterBody
}

/** "Wanjiku Grace Kamau" from SHA's parts. */
export function shaFullName(member: ShaMember): string {
  return [member.first_name, member.middle_name, member.last_name].filter(Boolean).join(' ')
}

/** Highest-scoring first; the backend already caps at 10 and drops scores below 50. */
export function strongMatch(score: number): boolean {
  return score >= 80
}
