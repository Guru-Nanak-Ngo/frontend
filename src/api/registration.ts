/**
 * Arrival registration / KYC (backend docs/registration.md):
 * search for duplicates → (merge) → SHA lookup with OTP → register.
 * Nothing is saved until `registerPatient` or `mergePatient`.
 */
import type { Appointment } from './appointments'
import { request, requestData } from './client'
import type { IdentificationType, MaritalStatus, Patient } from './patients'

export interface MatchCandidate {
  patient: Patient
  /** 50–100. Higher means more evidence it's the same person. */
  match_score: number
  /** English, from the backend (e.g. "Same identification number"). */
  reasons: string[]
}

export interface MatchSearch {
  /** The provisional patient: fills in missing criteria and is excluded from results. */
  patient_id?: string
  first_name?: string
  last_name?: string
  phone?: string
  date_of_birth?: string
  identification_type?: IdentificationType
  identification_number?: string
}

export interface ShaMember {
  cr_number: string
  first_name: string
  middle_name: string | null
  last_name: string
  gender: string | null
  date_of_birth: string | null
  phone: string | null
  identification: { type: IdentificationType; number: string }
  county: string | null
  sub_county: string | null
  membership: { status: string; scheme: string | null; member_type: string | null; registered_on: string | null }
}

/** Either the ID already belongs to another record, or an OTP was sent. */
export type ShaConsentResult =
  | { existing_patient: Patient }
  | { request_id: string; masked_phone: string; expires_at: string }

export interface ShaVerifyResult {
  request_id: string
  member: ShaMember
  valid_until: string
}

export interface RegisterBody {
  method: 'manual' | 'sha'
  sha_request_id?: string
  first_name?: string
  last_name?: string
  other_names?: string
  gender?: string
  date_of_birth?: string
  identification_type?: IdentificationType
  identification_number?: string
  phone?: string
  email?: string
  nationality?: string
  address?: string
  county?: string
  sub_county?: string
  occupation?: string
  marital_status?: MaritalStatus
  next_of_kin_name: string
  next_of_kin_phone: string
  next_of_kin_relationship?: string
}

/** Today's (or a date's) appointments whose patient is still provisional. */
export async function getRegistrationQueue(date?: string): Promise<Appointment[]> {
  return (await request<Appointment[]>(`/registration/queue${date ? `?date=${encodeURIComponent(date)}` : ''}`)).data
}

/** POST, so names, phones and ID numbers never go in a URL. 422 without phone, DOB or ID. */
export function searchMatches(body: MatchSearch): Promise<MatchCandidate[]> {
  return requestData<MatchCandidate[]>('/registration/search', { method: 'POST', body })
}

/** 404: not on SHA. 503: SHA unreachable. Both mean "register manually". */
export function shaConsent(body: {
  identification_type: IdentificationType
  identification_number: string
  patient_id?: string
}): Promise<ShaConsentResult> {
  return requestData<ShaConsentResult>('/registration/sha/consent', { method: 'POST', body })
}

/** 422 on a wrong or expired code. Nothing is saved yet. */
export function shaVerify(requestId: string, otp: string): Promise<ShaVerifyResult> {
  return requestData<ShaVerifyResult>('/registration/sha/verify', { method: 'POST', body: { request_id: requestId, otp } })
}

/** 409 if another record is registered with this ID: merge instead. */
export function registerPatient(id: string, body: RegisterBody): Promise<Patient> {
  return requestData<Patient>(`/patients/${encodeURIComponent(id)}/register`, { method: 'POST', body })
}

/** Staff-confirmed only: moves a provisional record into the existing one and archives it. */
export function mergePatient(id: string, intoPatientId: string): Promise<Patient> {
  return requestData<Patient>(`/patients/${encodeURIComponent(id)}/merge`, {
    method: 'POST',
    body: { into_patient_id: intoPatientId },
  })
}
