import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/client'
import { createPatient, listPatients, patientListQuery, type Patient } from '@/api/patients'
import {
  buildCreateBody,
  buildUpdateBody,
  duplicateFromError,
  emptyPatientForm,
  formFromPatient,
  isPatientFormDirty,
  patientServerErrors,
  todayIso,
  validatePatientForm,
} from '../patientRules'

// Fictional record only.
function patient(overrides: Partial<Patient> = {}): Patient {
  return {
    id: '01patient',
    patient_no: 'GNH-000123',
    first_name: 'Demo',
    last_name: 'Patient',
    other_names: null,
    full_name: 'Demo Patient',
    gender: 'female',
    date_of_birth: '1990-04-12',
    age: 36,
    phone: '254712000001',
    email: null,
    national_id: null,
    address: null,
    next_of_kin: { name: null, phone: null, relationship: null },
    source: 'staff',
    has_portal_account: false,
    created_at: null,
    updated_at: null,
    ...overrides,
  }
}

const valid = { ...emptyPatientForm(), first_name: 'Demo', last_name: 'Patient', phone: '0712 000 001', date_of_birth: '1990-04-12' }

describe('validatePatientForm', () => {
  it('accepts a valid form', () => {
    expect(validatePatientForm(valid, '2026-11-29')).toEqual({})
  })

  it('requires first name, last name and phone', () => {
    expect(validatePatientForm(emptyPatientForm(), '2026-11-29')).toEqual({
      first_name: 'patients.validation.firstNameRequired',
      last_name: 'patients.validation.lastNameRequired',
      phone: 'patients.validation.phoneRequired',
    })
  })

  it('checks Kenyan phones, dates and email', () => {
    const errors = validatePatientForm(
      { ...valid, phone: '+919800000003', next_of_kin_phone: '123', date_of_birth: '2026-12-01', email: 'x@' },
      '2026-11-29',
    )
    expect(errors.phone).toBe('patients.validation.phoneInvalid')
    expect(errors.next_of_kin_phone).toBe('patients.validation.phoneInvalid')
    expect(errors.date_of_birth).toBe('patients.validation.dobFuture')
    expect(errors.email).toBe('patients.validation.emailInvalid')
    expect(validatePatientForm({ ...valid, date_of_birth: '1899-12-31' }, '2026-11-29').date_of_birth).toBe(
      'patients.validation.dobTooOld',
    )
  })

  it('allows a missing date of birth (the form warns instead)', () => {
    expect(validatePatientForm({ ...valid, date_of_birth: '' }, '2026-11-29')).toEqual({})
  })

  it('formats today as YYYY-MM-DD', () => {
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})

describe('request bodies', () => {
  it('create: trims, normalises phones and leaves out blanks', () => {
    expect(buildCreateBody({ ...valid, first_name: ' Demo ', next_of_kin_phone: '0722 000 002', source: 'walk_in' })).toEqual({
      source: 'walk_in',
      first_name: 'Demo',
      last_name: 'Patient',
      date_of_birth: '1990-04-12',
      phone: '254712000001',
      next_of_kin_phone: '254722000002',
    })
  })

  it('update: sends only changed fields, with cleared fields as null', () => {
    const original = patient({ email: 'demo@example.test' })
    const form = formFromPatient(original)
    expect(buildUpdateBody(original, form)).toEqual({})

    form.phone = '0712 000 001' // same number, different format: not a change
    form.email = ''
    form.address = 'Nairobi'
    expect(buildUpdateBody(original, form)).toEqual({ email: null, address: 'Nairobi' })
  })

  it('detects unsaved changes', () => {
    const initial = formFromPatient(patient())
    expect(isPatientFormDirty(initial, { ...initial })).toBe(false)
    expect(isPatientFormDirty(initial, { ...initial, address: 'x' })).toBe(true)
  })
})

describe('server responses', () => {
  it('reads the existing record from a 409 duplicate', () => {
    const err = new ApiError('conflict', 409, null, { existing_patient_id: ['01abc'], existing_patient_no: ['GNH-000123'] })
    expect(duplicateFromError(err)).toEqual({ id: '01abc', patientNo: 'GNH-000123' })
    expect(duplicateFromError(new ApiError('conflict', 409))).toBeNull()
    expect(duplicateFromError(new ApiError('validation', 422))).toBeNull()
    expect(duplicateFromError(new Error('x'))).toBeNull()
  })

  it('maps 422 field errors', () => {
    expect(patientServerErrors({ phone: ['The phone must be a valid Kenyan mobile number.'], x: ['y'] })).toEqual({
      phone: 'The phone must be a valid Kenyan mobile number.',
    })
  })
})

describe('patients api', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stub(data: unknown = null, status = 200) {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data, meta: {}, errors: null }), { status }),
    )
    vi.stubGlobal('fetch', fn)
    return fn
  }

  it('builds the list query without empty values', () => {
    expect(patientListQuery({ q: '', gender: '', sort: 'last_name', page: 2 })).toBe('?sort=last_name&page=2')
  })

  it('lists and creates patients on the documented paths', async () => {
    let fn = stub([])
    await listPatients({ q: 'GNH-000123' })
    expect(fn.mock.calls[0]?.[0]).toBe('/api/v1/patients?q=GNH-000123')
    vi.unstubAllGlobals()
    fn = stub({}, 201)
    await createPatient({ first_name: 'Demo', last_name: 'Patient', phone: '254712000001' })
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/v1/patients')
    expect(init.method).toBe('POST')
  })
})
