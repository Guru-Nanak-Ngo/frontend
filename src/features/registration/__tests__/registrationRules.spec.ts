import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Patient } from '@/api/patients'
import { mergePatient, registerPatient, searchMatches, shaConsent, shaVerify } from '@/api/registration'
import { ageOn, buildRegisterBody, kycFromPatient, needsIdentification, strongMatch, validateKyc, type KycForm } from '../registrationRules'

// Fictional record only.
const provisional = {
  id: '01prov',
  patient_no: 'GNH-000201',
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
  source: 'public',
  has_portal_account: false,
  registration_status: 'provisional',
  created_at: null,
  updated_at: null,
} as Patient

function form(overrides: Partial<KycForm> = {}): KycForm {
  return {
    ...kycFromPatient(provisional),
    identification_type: 'national_id',
    identification_number: '12345678',
    county: 'Nairobi',
    next_of_kin_name: 'Demo Relative',
    next_of_kin_phone: '0722 000 002',
    ...overrides,
  }
}

describe('age and identification', () => {
  it('computes age on a date', () => {
    expect(ageOn('2008-11-30', '2026-11-29')).toBe(17)
    expect(ageOn('2008-11-29', '2026-11-29')).toBe(18)
    expect(ageOn('bad', '2026-11-29')).toBeNull()
  })

  it('requires an ID from age 18, and when the age is unknown', () => {
    expect(needsIdentification('2008-11-29', '2026-11-29')).toBe(true)
    expect(needsIdentification('2015-01-01', '2026-11-29')).toBe(false)
    expect(needsIdentification('', '2026-11-29')).toBe(true)
  })
})

describe('validateKyc', () => {
  it('accepts a complete manual registration', () => {
    expect(validateKyc(form(), 'manual', '2026-11-29')).toEqual({})
  })

  it('requires identity, county and next of kin for manual KYC', () => {
    const errors = validateKyc(form({ gender: '', county: '', identification_number: '', next_of_kin_name: '' }), 'manual', '2026-11-29')
    expect(errors).toMatchObject({
      gender: 'registration.validation.genderRequired',
      county: 'registration.validation.countyRequired',
      identification_number: 'registration.validation.idRequiredAdult',
      next_of_kin_name: 'registration.validation.kinNameRequired',
    })
  })

  it('lets a child register without an ID', () => {
    expect(validateKyc(form({ date_of_birth: '2016-05-01', identification_type: '', identification_number: '' }), 'manual', '2026-11-29')).toEqual({})
  })

  it('with SHA, only next of kin is required (identity comes from SHA)', () => {
    const errors = validateKyc(form({ first_name: '', county: '', identification_number: '', next_of_kin_phone: '' }), 'sha', '2026-11-29')
    expect(errors).toEqual({ next_of_kin_phone: 'registration.validation.kinPhoneRequired' })
  })
})

describe('buildRegisterBody', () => {
  it('manual: sends identity fields and normalised phones', () => {
    expect(buildRegisterBody(form(), 'manual')).toMatchObject({
      method: 'manual',
      first_name: 'Demo',
      date_of_birth: '1990-04-12',
      identification_type: 'national_id',
      identification_number: '12345678',
      county: 'Nairobi',
      phone: '254712000001',
      next_of_kin_phone: '254722000002',
    })
  })

  it('sha: sends the verification id and never the identity fields', () => {
    const body = buildRegisterBody(form(), 'sha', '01req')
    expect(body).toMatchObject({ method: 'sha', sha_request_id: '01req', next_of_kin_name: 'Demo Relative' })
    expect(body).not.toHaveProperty('first_name')
    expect(body).not.toHaveProperty('identification_number')
  })

  it('flags strong matches', () => {
    expect(strongMatch(100)).toBe(true)
    expect(strongMatch(55)).toBe(false)
  })
})

describe('registration api', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stub(data: unknown = {}) {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data, meta: {}, errors: null })),
    )
    vi.stubGlobal('fetch', fn)
    return fn
  }

  function call(fn: ReturnType<typeof stub>, i = 0): [string, RequestInit] {
    return fn.mock.calls[i] as unknown as [string, RequestInit]
  }

  it('searches with POST so identifiers stay out of URLs', async () => {
    const fn = stub([])
    await searchMatches({ patient_id: '01prov', identification_number: '12345678' })
    const [url, init] = call(fn)
    expect(url).toBe('/api/v1/registration/search')
    expect(init.method).toBe('POST')
    expect(url).not.toContain('12345678')
  })

  it('uses the documented SHA, register and merge paths', async () => {
    const fn = stub({})
    await shaConsent({ identification_type: 'national_id', identification_number: '12345678' })
    await shaVerify('01req', '123456')
    await registerPatient('01prov', { method: 'manual', next_of_kin_name: 'x', next_of_kin_phone: 'y' })
    await mergePatient('01prov', '01target')
    expect(fn.mock.calls.map((c) => c[0])).toEqual([
      '/api/v1/registration/sha/consent',
      '/api/v1/registration/sha/verify',
      '/api/v1/patients/01prov/register',
      '/api/v1/patients/01prov/merge',
    ])
    expect(call(fn, 3)[1].body).toBe('{"into_patient_id":"01target"}')
  })
})
