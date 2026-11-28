/**
 * Nurse triage and vital signs (backend docs/triage.md).
 * The early-warning score and suggested priority support the nurse's
 * decision; the nurse always confirms or overrides (with a reason).
 */
import { request, requestData } from './client'
import type { Visit } from './tags'

export type Priority = 'emergency' | 'urgent' | 'standard'
export type WarningLevel = 'low' | 'low_medium' | 'medium' | 'high' | (string & {})
export type Consciousness = 'alert' | 'new_confusion' | 'voice' | 'pain' | 'unresponsive'

export interface VitalFlag {
  field: string
  severity: 'warning' | 'critical' | (string & {})
  /** English, from the backend. */
  message: string
}

export interface VitalSigns {
  id: string
  recorded_at: string
  recorded_by: string | null
  temperature_c: number | null
  pulse_bpm: number | null
  respiratory_rate: number | null
  blood_pressure: { systolic: number; diastolic: number; display: string } | null
  spo2: number | null
  on_supplemental_oxygen: boolean
  weight_kg: number | null
  height_cm: number | null
  bmi: number | null
  pain_score: number | null
  blood_glucose_mmol: number | null
  muac_cm: number | null
  consciousness: Consciousness | null
  notes: string | null
  /** NEWS2 for adults; null for children (not validated for them). */
  early_warning_score: number | null
  warning_level: WarningLevel | null
  flags: VitalFlag[]
  suggested_priority: Priority | null
}

export interface TriageSummary {
  status: 'pending' | 'done' | (string & {})
  priority: Priority | null
  suggested_priority: Priority | null
  override_reason: string | null
  chief_complaint: string | null
  triaged_at: string | null
  early_warning_score: number | null
  warning_level: WarningLevel | null
  flags: VitalFlag[]
  latest_vitals_at: string | null
}

export interface TriageVisit extends Visit {
  patient?: { id: string; patient_no: string; full_name: string; gender: string | null; age: number | null; phone: string | null }
  appointment?: { id: string; reference: string; start_at: string; status: string } | null
  notes?: string | null
  triage: TriageSummary
  latest_vitals?: VitalSigns | null
}

export interface VitalsBody {
  temperature_c?: number
  pulse_bpm?: number
  respiratory_rate?: number
  systolic_bp?: number
  diastolic_bp?: number
  spo2?: number
  on_supplemental_oxygen?: boolean
  weight_kg?: number
  height_cm?: number
  pain_score?: number
  blood_glucose_mmol?: number
  muac_cm?: number
  consciousness?: Consciousness
  notes?: string
  chief_complaint?: string
}

/** Active visits waiting for triage, oldest arrival first. Needs `triage.view`. */
export async function getTriageQueue(department?: string): Promise<TriageVisit[]> {
  return (await request<TriageVisit[]>(`/triage/queue${department ? `?department=${encodeURIComponent(department)}` : ''}`)).data
}

export function getVisit(id: string): Promise<TriageVisit> {
  return requestData<TriageVisit>(`/visits/${encodeURIComponent(id)}`)
}

/** All readings for the visit (append-only). Needs `vitals.view`. */
export function getVisitVitals(id: string): Promise<VitalSigns[]> {
  return requestData<VitalSigns[]>(`/visits/${encodeURIComponent(id)}/vitals`)
}

/** 422 for implausible values, no measurement, or an inactive visit. */
export function recordVitals(id: string, body: VitalsBody): Promise<VitalSigns> {
  return requestData<VitalSigns>(`/visits/${encodeURIComponent(id)}/vitals`, { method: 'POST', body })
}

/** `override_reason` is required when `priority` differs from the latest suggestion. */
export function completeTriage(
  id: string,
  body: { priority: Priority; override_reason?: string; chief_complaint?: string },
): Promise<TriageVisit> {
  return requestData<TriageVisit>(`/visits/${encodeURIComponent(id)}/triage`, { method: 'POST', body })
}
