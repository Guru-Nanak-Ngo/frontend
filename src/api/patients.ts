/**
 * Patient registry (docs/api-contract.md → Patients, backend docs/patients.md).
 * Addressed by ULID only. Only documented fields are typed.
 *
 * Privacy: the list endpoint takes the search term in the query string
 * (`GET /patients?q=`), the only option the backend offers (open question Q19).
 * Page URLs in this app never contain search terms or patient details.
 */
import { request, requestData, type ApiResult } from './client'

export const GENDERS = ['male', 'female', 'other'] as const
export type Gender = (typeof GENDERS)[number]

export const PATIENT_SOURCES = ['staff', 'walk_in', 'public', 'patient_app', 'ai_agent'] as const
export type PatientSource = (typeof PATIENT_SOURCES)[number]

/** Sources staff may choose when registering. */
export const REGISTRATION_SOURCES = ['staff', 'walk_in'] as const
export type RegistrationSource = (typeof REGISTRATION_SOURCES)[number]

export const IDENTIFICATION_TYPES = ['national_id', 'birth_certificate', 'alien_id', 'refugee_id', 'passport'] as const
export type IdentificationType = (typeof IDENTIFICATION_TYPES)[number]

export const MARITAL_STATUSES = ['single', 'married', 'divorced', 'widowed', 'separated'] as const
export type MaritalStatus = (typeof MARITAL_STATUSES)[number]

/** `provisional` = created by a booking with minimal details; `registered` = full KYC done. */
export type RegistrationStatus = 'provisional' | 'registered'

export interface Coverage {
  provider: string
  member_number: string
  status: string
  scheme: string | null
  member_type: string | null
  source: string | null
  verified_at: string | null
}

export const PATIENT_SORTS = ['created_at', 'last_name', 'first_name', 'patient_no', 'date_of_birth'] as const
export type PatientSort = (typeof PATIENT_SORTS)[number]

export interface Patient {
  id: string
  patient_no: string
  first_name: string
  last_name: string
  other_names: string | null
  full_name: string
  gender: Gender | null
  date_of_birth: string | null
  age: number | null
  phone: string
  email: string | null
  national_id: string | null
  address: string | null
  next_of_kin: { name: string | null; phone: string | null; relationship: string | null }
  source: PatientSource
  has_portal_account: boolean
  /** KYC fields (backend `082db88`). Optional so older payloads still type-check. */
  identification?: { type: IdentificationType; number: string } | null
  nationality?: string | null
  county?: string | null
  sub_county?: string | null
  occupation?: string | null
  marital_status?: MaritalStatus | null
  registration_status?: RegistrationStatus
  registered_at?: string | null
  coverages?: Coverage[]
  merged_into?: { id: string; patient_no: string }
  created_at: string | null
  updated_at: string | null
}

export interface PatientListParams {
  q?: string
  gender?: Gender | ''
  source?: PatientSource | ''
  sort?: PatientSort
  direction?: 'asc' | 'desc'
  page?: number
  per_page?: number
}

/** Writable fields. Next of kin is sent flat, as the backend expects. */
export interface PatientBody {
  first_name?: string
  last_name?: string
  other_names?: string | null
  gender?: Gender | null
  date_of_birth?: string | null
  phone?: string
  email?: string | null
  national_id?: string | null
  address?: string | null
  next_of_kin_name?: string | null
  next_of_kin_phone?: string | null
  next_of_kin_relationship?: string | null
  source?: RegistrationSource
}

export function patientListQuery(params: PatientListParams): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    query.set(key, String(value))
  }
  const text = query.toString()
  return text ? `?${text}` : ''
}

const patientPath = (id: string) => `/patients/${encodeURIComponent(id)}`

export function listPatients(params: PatientListParams = {}, signal?: AbortSignal): Promise<ApiResult<Patient[]>> {
  return request<Patient[]>(`/patients${patientListQuery(params)}`, { signal })
}

export function getPatient(id: string): Promise<Patient> {
  return requestData<Patient>(patientPath(id))
}

/** 409 (ApiError kind `conflict`) means an exact duplicate exists: see `duplicateFromError`. */
export function createPatient(body: PatientBody): Promise<Patient> {
  return requestData<Patient>('/patients', { method: 'POST', body })
}

export function updatePatient(id: string, body: PatientBody): Promise<Patient> {
  return requestData<Patient>(patientPath(id), { method: 'PATCH', body })
}

/** Soft delete ("archive"). Admins only. */
export async function archivePatient(id: string): Promise<void> {
  await request<null>(patientPath(id), { method: 'DELETE' })
}
