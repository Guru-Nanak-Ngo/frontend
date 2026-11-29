/**
 * Consultation notes form helpers (backend docs/consultations.md › Notes format).
 * The AI draft is a proposal: the doctor edits it and signs. Nothing here
 * decides clinical content; it only converts the form and catches empty rows.
 */
import type { Certainty, ConsultationNotes, Diagnosis, NoteMedication } from '@/api/consultations'

export const CERTAINTIES: readonly Certainty[] = ['provisional', 'confirmed', 'differential']

export const NOTE_TEXT_FIELDS = [
  'chief_complaint',
  'history_of_present_illness',
  'examination',
  'assessment',
  'plan',
  'follow_up',
  'patient_advice',
] as const

export type NoteTextField = (typeof NOTE_TEXT_FIELDS)[number]

export interface DiagnosisRow {
  description: string
  icd10: string
  certainty: Certainty
}

export interface MedicationRow {
  name: string
  dose: string
  route: string
  frequency: string
  duration: string
}

export interface NotesForm extends Record<NoteTextField, string> {
  diagnoses: DiagnosisRow[]
  medications: MedicationRow[]
  /** One investigation per line. */
  investigations: string
}

export function emptyDiagnosis(): DiagnosisRow {
  return { description: '', icd10: '', certainty: 'provisional' }
}

export function emptyMedication(): MedicationRow {
  return { name: '', dose: '', route: '', frequency: '', duration: '' }
}

function text(value: string | null | undefined): string {
  return value ?? ''
}

export function notesToForm(notes: ConsultationNotes | null | undefined): NotesForm {
  const form = Object.fromEntries(NOTE_TEXT_FIELDS.map((f) => [f, text(notes?.[f])])) as Record<NoteTextField, string>
  return {
    ...form,
    diagnoses: (notes?.diagnoses ?? []).map((d) => ({
      description: text(d.description),
      icd10: text(d.icd10),
      certainty: (CERTAINTIES as readonly string[]).includes(d.certainty) ? (d.certainty as Certainty) : 'provisional',
    })),
    medications: (notes?.medications ?? []).map((m) => ({
      name: text(m.name),
      dose: text(m.dose),
      route: text(m.route),
      frequency: text(m.frequency),
      duration: text(m.duration),
    })),
    investigations: (notes?.investigations ?? []).join('\n'),
  }
}

const orNull = (value: string): string | null => (value.trim() ? value.trim() : null)

const isBlankRow = (row: object): boolean =>
  Object.entries(row).every(([key, value]) => key === 'certainty' || !String(value).trim())

/** Body for PATCH /consultations/{id}/notes. Blank rows are dropped. */
export function formToNotes(form: NotesForm): Partial<ConsultationNotes> {
  const body: Partial<ConsultationNotes> = {}
  for (const field of NOTE_TEXT_FIELDS) body[field] = orNull(form[field])
  body.diagnoses = form.diagnoses
    .filter((d) => !isBlankRow(d))
    .map<Diagnosis>((d) => ({ description: d.description.trim(), icd10: orNull(d.icd10)?.toUpperCase() ?? null, certainty: d.certainty }))
  body.medications = form.medications
    .filter((m) => !isBlankRow(m))
    .map<NoteMedication>((m) => ({
      name: m.name.trim(),
      dose: orNull(m.dose),
      route: orNull(m.route),
      frequency: orNull(m.frequency),
      duration: orNull(m.duration),
    }))
  body.investigations = form.investigations
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  return body
}

export interface NotesProblems {
  /** Row indexes with a missing description. */
  diagnoses: number[]
  /** Row indexes with a missing drug name. */
  medications: number[]
  /** ICD-10 codes that don't look like one (letter, two digits, optional .x). */
  icd10: number[]
}

const ICD10 = /^[A-Z]\d{2}(\.[0-9A-Z]{1,4})?$/i

export function validateNotes(form: NotesForm): NotesProblems {
  const problems: NotesProblems = { diagnoses: [], medications: [], icd10: [] }
  form.diagnoses.forEach((d, i) => {
    if (isBlankRow(d)) return
    if (!d.description.trim()) problems.diagnoses.push(i)
    if (d.icd10.trim() && !ICD10.test(d.icd10.trim())) problems.icd10.push(i)
  })
  form.medications.forEach((m, i) => {
    if (!isBlankRow(m) && !m.name.trim()) problems.medications.push(i)
  })
  return problems
}

export function hasProblems(problems: NotesProblems): boolean {
  return problems.diagnoses.length + problems.medications.length + problems.icd10.length > 0
}

/** The backend refuses to sign without an assessment or a plan. */
export function readyToSign(form: NotesForm): boolean {
  return Boolean(form.assessment.trim() || form.plan.trim())
}

/** Statuses where the session is still live (recording on the phone or typed notes here). */
export function isLive(status: string): boolean {
  return status === 'awaiting_consent' || status === 'recording' || status === 'paused'
}
