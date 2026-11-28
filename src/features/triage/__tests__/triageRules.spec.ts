import { afterEach, describe, expect, it, vi } from 'vitest'
import { completeTriage, getTriageQueue, recordVitals } from '@/api/triage'
import { needsTriage, unsupportedActions } from '@/domain/appointments'
import {
  buildVitalsBody,
  emptyVitalsForm,
  minutesSince,
  needsOverrideReason,
  priorityTone,
  validateVitals,
  warningTone,
} from '@/domain/triage'

function form(values: Record<string, string> = {}) {
  const f = emptyVitalsForm()
  Object.assign(f.values, values)
  return f
}

describe('validateVitals (mirrors backend ranges)', () => {
  it('needs at least one measurement', () => {
    expect(validateVitals(emptyVitalsForm())).toEqual({ _form: 'triage.validation.atLeastOne' })
    expect(validateVitals({ ...emptyVitalsForm(), consciousness: 'alert' })).toEqual({})
  })

  it('catches typos outside plausible ranges', () => {
    expect(validateVitals(form({ temperature_c: '394' })).temperature_c).toBe('triage.validation.range')
    expect(validateVitals(form({ spo2: '101' })).spo2).toBe('triage.validation.range')
    expect(validateVitals(form({ pulse_bpm: 'abc' })).pulse_bpm).toBe('triage.validation.number')
    expect(validateVitals(form({ temperature_c: '39.4', pulse_bpm: '126' }))).toEqual({})
  })

  it('needs both blood pressures, with diastolic below systolic', () => {
    expect(validateVitals(form({ systolic_bp: '120' })).diastolic_bp).toBe('triage.validation.bpPair')
    expect(validateVitals(form({ diastolic_bp: '80' })).systolic_bp).toBe('triage.validation.bpPair')
    expect(validateVitals(form({ systolic_bp: '90', diastolic_bp: '95' })).diastolic_bp).toBe('triage.validation.bpOrder')
    expect(validateVitals(form({ systolic_bp: '120', diastolic_bp: '80' }))).toEqual({})
  })
})

describe('number inputs', () => {
  it('accepts numbers as Vue gives them from type="number" inputs', () => {
    const f = emptyVitalsForm()
    f.values.pulse_bpm = 126
    f.values.temperature_c = 394
    expect(validateVitals(f).temperature_c).toBe('triage.validation.range')
    f.values.temperature_c = 39.4
    expect(validateVitals(f)).toEqual({})
    expect(buildVitalsBody(f)).toEqual({ pulse_bpm: 126, temperature_c: 39.4 })
  })
})

describe('buildVitalsBody', () => {
  it('sends only measured values as numbers, oxygen with SpO₂, and the complaint', () => {
    const f = form({ spo2: '90', temperature_c: '39.4', systolic_bp: '98', diastolic_bp: '60' })
    f.on_supplemental_oxygen = true
    f.consciousness = 'alert'
    f.chief_complaint = ' Difficulty breathing '
    expect(buildVitalsBody(f)).toEqual({
      spo2: 90,
      temperature_c: 39.4,
      systolic_bp: 98,
      diastolic_bp: 60,
      on_supplemental_oxygen: true,
      consciousness: 'alert',
      chief_complaint: 'Difficulty breathing',
    })
    expect(buildVitalsBody(form({ pulse_bpm: '80' }))).toEqual({ pulse_bpm: 80 })
  })
})

describe('priority rules', () => {
  it('requires a reason only when the nurse differs from the suggestion', () => {
    expect(needsOverrideReason('urgent', 'standard')).toBe(true)
    expect(needsOverrideReason('standard', 'standard')).toBe(false)
    expect(needsOverrideReason('urgent', null)).toBe(false)
    expect(needsOverrideReason('', 'urgent')).toBe(false)
  })

  it('colours priorities and warning levels', () => {
    expect(priorityTone('emergency')).toBe('alert')
    expect(priorityTone('urgent')).toBe('warning')
    expect(warningTone('high')).toBe('alert')
    expect(warningTone('low_medium')).toBe('warning')
    expect(warningTone(null)).toBe('neutral')
  })

  it('computes waiting minutes', () => {
    expect(minutesSince('2026-11-30T08:00:00+03:00', new Date('2026-11-30T08:25:30+03:00').getTime())).toBe(25)
    expect(minutesSince(null)).toBeNull()
  })

  it('treats record_vitals on an appointment as a link to triage, not an unsupported action', () => {
    expect(needsTriage(['record_vitals', 'cancel'])).toBe(true)
    expect(unsupportedActions(['record_vitals', 'collect_payment'])).toEqual(['collect_payment'])
  })
})

describe('triage api', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stub(data: unknown = {}) {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data, meta: {}, errors: null })),
    )
    vi.stubGlobal('fetch', fn)
    return fn
  }

  it('uses the documented paths', async () => {
    const fn = stub([])
    await getTriageQueue('general-opd')
    await recordVitals('01v', { pulse_bpm: 80 })
    await completeTriage('01v', { priority: 'urgent', override_reason: 'Severe pain' })
    expect(fn.mock.calls.map((c) => c[0])).toEqual([
      '/api/v1/triage/queue?department=general-opd',
      '/api/v1/visits/01v/vitals',
      '/api/v1/visits/01v/triage',
    ])
    expect((fn.mock.calls[2] as unknown as [string, RequestInit])[1].body).toBe('{"priority":"urgent","override_reason":"Severe pain"}')
  })
})
