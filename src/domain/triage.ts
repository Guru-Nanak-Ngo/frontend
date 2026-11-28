/**
 * Triage display rules and client checks. Ranges mirror backend
 * RecordVitalsRequest (docs/triage.md); the server validates and scores.
 * Nothing here scores or decides: the backend suggests, the nurse decides.
 */
import type { Consciousness, Priority, VitalsBody, WarningLevel } from '@/api/triage'

export const PRIORITIES: readonly Priority[] = ['emergency', 'urgent', 'standard']
export const CONSCIOUSNESS: readonly Consciousness[] = ['alert', 'new_confusion', 'voice', 'pain', 'unresponsive']

export type NumericVital =
  | 'respiratory_rate'
  | 'spo2'
  | 'temperature_c'
  | 'systolic_bp'
  | 'diastolic_bp'
  | 'pulse_bpm'
  | 'weight_kg'
  | 'height_cm'
  | 'pain_score'
  | 'blood_glucose_mmol'
  | 'muac_cm'

export interface VitalSpec {
  key: NumericVital
  min: number
  max: number
  step: number
  /** Core NEWS2 parameters come first on the form. */
  core: boolean
}

export const VITALS: readonly VitalSpec[] = [
  { key: 'respiratory_rate', min: 4, max: 80, step: 1, core: true },
  { key: 'spo2', min: 50, max: 100, step: 1, core: true },
  { key: 'temperature_c', min: 30, max: 45, step: 0.1, core: true },
  { key: 'systolic_bp', min: 50, max: 300, step: 1, core: true },
  { key: 'diastolic_bp', min: 20, max: 200, step: 1, core: true },
  { key: 'pulse_bpm', min: 20, max: 250, step: 1, core: true },
  { key: 'weight_kg', min: 0.3, max: 400, step: 0.1, core: false },
  { key: 'height_cm', min: 20, max: 250, step: 0.5, core: false },
  { key: 'pain_score', min: 0, max: 10, step: 1, core: false },
  { key: 'blood_glucose_mmol', min: 0.5, max: 40, step: 0.1, core: false },
  { key: 'muac_cm', min: 5, max: 50, step: 0.1, core: false },
]

export interface VitalsForm {
  /** Strings, or numbers: Vue's v-model on type="number" inputs yields numbers. */
  values: Record<NumericVital, string | number>
  on_supplemental_oxygen: boolean
  consciousness: Consciousness | ''
  chief_complaint: string
  notes: string
}

export function emptyVitalsForm(): VitalsForm {
  return {
    values: Object.fromEntries(VITALS.map((v) => [v.key, ''])) as Record<NumericVital, string>,
    on_supplemental_oxygen: false,
    consciousness: '',
    chief_complaint: '',
    notes: '',
  }
}

/** A form value as trimmed text ('' when empty), whether it arrived as a string or a number. */
function text(value: string | number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value).trim()
}

/** Field → i18n key. `_form` holds form-level errors. */
export type VitalsErrors = Partial<Record<NumericVital | '_form', string>>

export function validateVitals(form: VitalsForm): VitalsErrors {
  const errors: VitalsErrors = {}
  let any = form.consciousness !== ''
  for (const spec of VITALS) {
    const value = text(form.values[spec.key])
    if (!value) continue
    any = true
    const n = Number(value)
    if (!Number.isFinite(n)) errors[spec.key] = 'triage.validation.number'
    else if (n < spec.min || n > spec.max) errors[spec.key] = 'triage.validation.range'
  }
  const sys = text(form.values.systolic_bp)
  const dia = text(form.values.diastolic_bp)
  if ((sys && !dia) || (!sys && dia)) errors[sys ? 'diastolic_bp' : 'systolic_bp'] = 'triage.validation.bpPair'
  else if (sys && dia && !errors.systolic_bp && !errors.diastolic_bp && Number(dia) >= Number(sys)) {
    errors.diastolic_bp = 'triage.validation.bpOrder'
  }
  if (!any) errors._form = 'triage.validation.atLeastOne'
  return errors
}

export function buildVitalsBody(form: VitalsForm): VitalsBody {
  const body: Record<string, unknown> = {}
  for (const spec of VITALS) {
    const value = text(form.values[spec.key])
    if (value) body[spec.key] = Number(value)
  }
  // Oxygen only matters alongside SpO₂; send it whenever SpO₂ is measured.
  if (text(form.values.spo2)) body.on_supplemental_oxygen = form.on_supplemental_oxygen
  if (form.consciousness) body.consciousness = form.consciousness
  if (form.chief_complaint.trim()) body.chief_complaint = form.chief_complaint.trim()
  if (form.notes.trim()) body.notes = form.notes.trim()
  return body as VitalsBody
}

/** The backend requires a reason when the nurse's priority differs from the suggestion. */
export function needsOverrideReason(chosen: Priority | '', suggested: Priority | null): boolean {
  return chosen !== '' && suggested !== null && chosen !== suggested
}

export function priorityTone(priority: Priority | null): 'alert' | 'warning' | 'neutral' {
  return priority === 'emergency' ? 'alert' : priority === 'urgent' ? 'warning' : 'neutral'
}

export function warningTone(level: WarningLevel | null): 'alert' | 'warning' | 'success' | 'neutral' {
  if (level === 'high') return 'alert'
  if (level === 'medium' || level === 'low_medium') return 'warning'
  if (level === 'low') return 'success'
  return 'neutral'
}

/** Minutes since `iso`, for "waiting 25 min". */
export function minutesSince(iso: string | null | undefined, now: number = Date.now()): number | null {
  if (!iso) return null
  const t = new Date(iso).getTime()
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((now - t) / 60000))
}
