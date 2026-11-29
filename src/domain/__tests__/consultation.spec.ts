import { describe, expect, it } from 'vitest'
import type { ConsultationNotes } from '@/api/consultations'
import {
  emptyDiagnosis,
  emptyMedication,
  formToNotes,
  hasProblems,
  notesToForm,
  readyToSign,
  validateNotes,
} from '../consultation'
import { emptyPrescribeRow, rowToItem, validatePrescribeRows } from '../pharmacy'

// Fictional notes only.
const draft: ConsultationNotes = {
  chief_complaint: 'Sore throat for 2 days',
  history_of_present_illness: null,
  examination: 'Pharynx erythematous.',
  assessment: 'Acute pharyngitis, likely viral.',
  diagnoses: [{ description: 'Acute pharyngitis', icd10: 'J02.9', certainty: 'provisional' }],
  plan: null,
  medications: [{ name: 'Paracetamol', dose: '1 g', route: 'oral', frequency: 'tds', duration: '3 days' }],
  investigations: ['Full blood count', 'CRP'],
  follow_up: null,
  patient_advice: 'Fluids.',
  red_flags: ['Temperature 38.6 °C'],
  missing_information: [],
}

describe('consultation notes form', () => {
  it('round-trips the notes, keeping lists and turning blanks into null', () => {
    const form = notesToForm(draft)
    expect(form.investigations).toBe('Full blood count\nCRP')
    const body = formToNotes(form)
    expect(body).toMatchObject({
      chief_complaint: 'Sore throat for 2 days',
      history_of_present_illness: null,
      plan: null,
      diagnoses: [{ description: 'Acute pharyngitis', icd10: 'J02.9', certainty: 'provisional' }],
      medications: [{ name: 'Paracetamol', dose: '1 g', route: 'oral', frequency: 'tds', duration: '3 days' }],
      investigations: ['Full blood count', 'CRP'],
    })
    // AI-only lists are never sent back by the form.
    expect(body).not.toHaveProperty('red_flags')
  })

  it('starts empty without a draft', () => {
    const form = notesToForm(null)
    expect(form.assessment).toBe('')
    expect(form.diagnoses).toEqual([])
  })

  it('drops blank rows and upper-cases ICD-10 codes', () => {
    const form = notesToForm(null)
    form.diagnoses.push(emptyDiagnosis(), { description: 'Malaria', icd10: 'b54', certainty: 'confirmed' })
    form.medications.push(emptyMedication())
    const body = formToNotes(form)
    expect(body.diagnoses).toEqual([{ description: 'Malaria', icd10: 'B54', certainty: 'confirmed' }])
    expect(body.medications).toEqual([])
  })

  it('flags rows without a description or drug name, and odd ICD-10 codes', () => {
    const form = notesToForm(null)
    form.diagnoses.push({ description: '', icd10: 'J02.9', certainty: 'provisional' }, { description: 'X', icd10: 'nope', certainty: 'provisional' })
    form.medications.push({ ...emptyMedication(), dose: '500mg' })
    const problems = validateNotes(form)
    expect(problems).toEqual({ diagnoses: [0], medications: [0], icd10: [1] })
    expect(hasProblems(problems)).toBe(true)
    expect(hasProblems(validateNotes(notesToForm(draft)))).toBe(false)
  })

  it('needs an assessment or a plan to sign', () => {
    const form = notesToForm(null)
    expect(readyToSign(form)).toBe(false)
    form.plan = 'Review in 3 days'
    expect(readyToSign(form)).toBe(true)
  })
})

describe('prescribe rows', () => {
  it('needs a drug and a frequency; prn and no-duration rows need a quantity', () => {
    const rows = [
      { ...emptyPrescribeRow(), dose: '1g' },
      { ...emptyPrescribeRow(), drug: 'PARA500', drug_name: 'Paracetamol', frequency: 'prn' },
      { ...emptyPrescribeRow(), drug: 'AMOX500', drug_name: 'Amoxicillin', frequency: 'tds', duration_days: '5' },
      { ...emptyPrescribeRow(), drug_name: 'Herbal tea', frequency: 'od', duration_days: '400' },
      { ...emptyPrescribeRow(), drug: 'X', frequency: 'od', duration_days: 'two' },
    ]
    expect(validatePrescribeRows(rows)).toEqual({
      0: ['drug', 'frequency', 'quantity'],
      1: ['quantity'],
      3: ['duration'],
      4: ['number'],
    })
  })

  it('ignores blank rows', () => {
    expect(validatePrescribeRows([emptyPrescribeRow()])).toEqual({})
  })

  it('sends a catalogue code or a free-text name, never both', () => {
    expect(rowToItem({ ...emptyPrescribeRow(), drug: 'AMOX500', drug_name: 'Amoxicillin 500mg', dose: '500mg', frequency: 'tds', duration_days: '5' })).toEqual({
      drug: 'AMOX500',
      dose: '500mg',
      dose_units: 1,
      route: 'oral',
      frequency: 'tds',
      duration_days: 5,
    })
    expect(rowToItem({ ...emptyPrescribeRow(), drug_name: ' Herbal tea ', frequency: 'od', quantity: '1' })).toEqual({
      drug_name: 'Herbal tea',
      dose_units: 1,
      route: 'oral',
      frequency: 'od',
      quantity: 1,
    })
  })
})
