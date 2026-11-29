/**
 * Doctor queue and consultations (backend docs/triage.md › doctor-queue,
 * docs/consultations.md, docs/pharmacy.md › lab on the doctor queue).
 * Buttons come from `allowed_actions`; only the doctor running a consultation
 * gets any (everyone else 403s).
 */
import { requestData } from './client'
import type { Appointment } from './appointments'
import type { TriageSummary, VitalSigns } from './triage'

export interface QueueLab {
  open: number
  ready: number
  results_ready: boolean
  critical: boolean
  latest_completed_at: string | null
}

export interface DoctorQueueEntry {
  appointment: Appointment
  triage: TriageSummary | null
  /** Null when the patient has no lab orders. */
  lab: QueueLab | null
}

export interface DoctorQueue {
  /** In consultation first, then results ready, then emergency → urgent → standard. */
  queue: DoctorQueueEntry[]
  awaiting_triage: DoctorQueueEntry[]
}

export interface DoctorQueueParams {
  date?: string
  practitioner?: string
  /** Only the signed-in doctor's own list. */
  mine?: boolean
}

export function getDoctorQueue(params: DoctorQueueParams = {}, signal?: AbortSignal): Promise<DoctorQueue> {
  const q = new URLSearchParams()
  if (params.date) q.set('date', params.date)
  if (params.practitioner) q.set('practitioner', params.practitioner)
  if (params.mine) q.set('mine', '1')
  const text = q.toString()
  return requestData<DoctorQueue>(`/appointments/doctor-queue${text ? `?${text}` : ''}`, { signal })
}

export type ConsultationStatus =
  | 'awaiting_consent'
  | 'recording'
  | 'paused'
  | 'processing'
  | 'draft_ready'
  | 'failed'
  | 'signed'
  | 'cancelled'
  | (string & {})

export type Certainty = 'confirmed' | 'provisional' | 'differential'

export interface Diagnosis {
  description: string
  icd10: string | null
  certainty: Certainty | (string & {})
}

export interface NoteMedication {
  name: string
  dose: string | null
  route: string | null
  frequency: string | null
  duration: string | null
}

export interface ConsultationNotes {
  chief_complaint: string | null
  history_of_present_illness: string | null
  examination: string | null
  assessment: string | null
  diagnoses: Diagnosis[]
  plan: string | null
  medications: NoteMedication[]
  investigations: string[]
  follow_up: string | null
  patient_advice: string | null
  /** Written by the AI: show prominently, read-only. */
  red_flags?: string[]
  missing_information?: string[]
}

export interface TranscriptSegment {
  sequence: number
  source: string
  text: string
  duration_ms: number | null
  confidence: number | null
  received_at: string
}

export interface Consultation {
  id: string
  status: ConsultationStatus
  language: 'en-KE' | 'sw-KE' | (string & {})
  appointment?: { id: string; reference: string; start_at: string; status: string }
  patient?: { id: string; patient_no: string; full_name: string; gender: string | null; age: number | null }
  practitioner?: { id: string; name: string }
  context?: { visit_no: string; triage: TriageSummary | null; latest_vitals: VitalSigns | null }
  consent: { confirmed: boolean; confirmed_at: string | null }
  started_at: string
  ended_at: string | null
  next_sequence?: number
  transcript?: { text: string; segments: TranscriptSegment[] }
  draft_notes: ConsultationNotes | null
  final_notes: ConsultationNotes | null
  ai: { model: string | null; generated_at: string | null; error: string | null }
  signed: { by: string | null; at: string } | null
  allowed_actions: string[]
}

const path = (id: string, suffix = '') => `/consultations/${encodeURIComponent(id)}${suffix}`

export function getConsultation(id: string): Promise<Consultation> {
  return requestData<Consultation>(path(id))
}

/** 404 until the appointment has been started. */
export function getAppointmentConsultation(appointmentId: string): Promise<Consultation> {
  return requestData<Consultation>(`/appointments/${encodeURIComponent(appointmentId)}/consultation`)
}

export function confirmConsent(id: string, language?: string): Promise<Consultation> {
  return requestData<Consultation>(path(id, '/consent'), {
    method: 'POST',
    body: language ? { confirmed: true, language } : { confirmed: true },
  })
}

/** Typed or dictated text, allowed while recording or paused. */
export function addTranscript(id: string, text: string): Promise<unknown> {
  return requestData<unknown>(path(id, '/transcript'), { method: 'POST', body: { text } })
}

export type SessionAction = 'pause' | 'resume' | 'stop' | 'draft'

/** pause / resume / stop / draft (mid-session draft or regenerate). */
export function runSessionAction(id: string, action: SessionAction): Promise<Consultation> {
  return requestData<Consultation>(path(id, `/${action}`), { method: 'POST', body: {} })
}

/** Lists (diagnoses, medications, investigations) replace the existing list. */
export function saveNotes(id: string, notes: Partial<ConsultationNotes>): Promise<Consultation> {
  return requestData<Consultation>(path(id, '/notes'), { method: 'PATCH', body: notes })
}

export function signConsultation(id: string, completeAppointment: boolean): Promise<Consultation> {
  return requestData<Consultation>(path(id, '/sign'), {
    method: 'POST',
    body: { complete_appointment: completeAppointment },
  })
}

/** Signed consultations, newest first. */
export function listPatientConsultations(patientId: string): Promise<Consultation[]> {
  return requestData<Consultation[]>(`/patients/${encodeURIComponent(patientId)}/consultations`)
}
