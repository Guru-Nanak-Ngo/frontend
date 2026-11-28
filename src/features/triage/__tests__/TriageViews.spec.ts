import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { TriageVisit, VitalSigns } from '@/api/triage'
import { useAuthStore } from '@/stores/auth'
import TriageQueueView from '../TriageQueueView.vue'
import VisitTriageView from '../VisitTriageView.vue'

vi.mock('@/api/triage', () => ({
  getTriageQueue: vi.fn<typeof import('@/api/triage').getTriageQueue>(),
  getVisit: vi.fn<typeof import('@/api/triage').getVisit>(),
  getVisitVitals: vi.fn<typeof import('@/api/triage').getVisitVitals>(async () => []),
  recordVitals: vi.fn<typeof import('@/api/triage').recordVitals>(),
  completeTriage: vi.fn<typeof import('@/api/triage').completeTriage>(),
}))
vi.mock('@/api/departments', () => ({ listDepartments: vi.fn<typeof import('@/api/departments').listDepartments>(async () => []) }))
const api = await import('@/api/triage')

// Fictional data only.
function visit(overrides: Partial<TriageVisit> = {}): TriageVisit {
  return {
    id: '01visit',
    visit_no: 'V-000042',
    type: 'outpatient',
    status: 'active',
    location: null,
    department: { slug: 'general-opd', name: 'General OPD' },
    practitioner: null,
    opened_at: '2026-11-30T08:00:00+03:00',
    closed_at: null,
    active_tags: [],
    allowed_actions: ['record_vitals'],
    patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', gender: 'female', age: 36, phone: null },
    triage: {
      status: 'pending',
      priority: null,
      suggested_priority: null,
      override_reason: null,
      chief_complaint: null,
      triaged_at: null,
      early_warning_score: null,
      warning_level: null,
      flags: [],
      latest_vitals_at: null,
    },
    latest_vitals: null,
    ...overrides,
  }
}

const reading: VitalSigns = {
  id: '01vs',
  recorded_at: '2026-11-30T08:20:00+03:00',
  recorded_by: 'Nurse',
  temperature_c: 39.4,
  pulse_bpm: 126,
  respiratory_rate: 26,
  blood_pressure: { systolic: 98, diastolic: 60, display: '98/60' },
  spo2: 89,
  on_supplemental_oxygen: false,
  weight_kg: null,
  height_cm: null,
  bmi: null,
  pain_score: null,
  blood_glucose_mmol: null,
  muac_cm: null,
  consciousness: 'alert',
  notes: null,
  early_warning_score: 11,
  warning_level: 'high',
  flags: [
    { field: 'spo2', severity: 'critical', message: 'Very low oxygen saturation (SpO₂ < 90%)' },
    { field: 'temperature_c', severity: 'warning', message: 'Fever (≥ 38 °C)' },
  ],
  suggested_priority: 'emergency',
}

function router() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/triage', name: 'triage-queue', component: { template: '<div />' } },
      { path: '/triage/:id', name: 'visit-triage', component: { template: '<div />' } },
    ],
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  useAuthStore().permissions = ['triage.view', 'triage.perform', 'vitals.record', 'vitals.view', 'visits.view', 'tags.scan']
  for (const fn of Object.values(api)) vi.mocked(fn).mockClear()
})

describe('TriageQueueView', () => {
  it('lists waiting patients with a Triage link and the scan button', async () => {
    vi.mocked(api.getTriageQueue).mockResolvedValue([visit()])
    const wrapper = mount(TriageQueueView, { global: { plugins: [router()] } })
    await flushPromises()
    expect(wrapper.text()).toContain('Demo Patient')
    expect(wrapper.text()).toContain('1 waiting')
    expect(wrapper.find('a.button').attributes('href')).toBe('/triage/01visit')
    expect(wrapper.text()).toContain('Scan card')
  })

  it('says when nobody is waiting', async () => {
    vi.mocked(api.getTriageQueue).mockResolvedValue([])
    const wrapper = mount(TriageQueueView, { global: { plugins: [router()] } })
    await flushPromises()
    expect(wrapper.text()).toContain('Nobody is waiting for triage.')
  })
})

describe('VisitTriageView', () => {
  async function render(v = visit()) {
    vi.mocked(api.getVisit).mockResolvedValue(v)
    const wrapper = mount(VisitTriageView, { props: { id: '01visit' }, global: { plugins: [router()] } })
    await flushPromises()
    return wrapper
  }

  it('records vitals, shows the score and flags, and preselects the suggestion', async () => {
    vi.mocked(api.recordVitals).mockResolvedValue(reading)
    const wrapper = await render()
    expect(wrapper.text()).toContain('Record vital signs first.')

    await wrapper.find('#vital-spo2').setValue('89')
    await wrapper.find('#vital-temperature_c').setValue('39.4')
    await wrapper.findAll('form')[0]!.trigger('submit')
    await flushPromises()
    expect(api.recordVitals).toHaveBeenCalledWith('01visit', { spo2: 89, temperature_c: 39.4, on_supplemental_oxygen: false })

    const result = wrapper.find('.result')
    expect(result.text()).toContain('NEWS2 11, high')
    expect(result.text()).toContain('Suggested: Emergency')
    expect(result.find('li.critical').text()).toContain('Very low oxygen saturation')
    expect((wrapper.find('input[value="emergency"]').element as HTMLInputElement).checked).toBe(true)
  })

  it('blocks out-of-range typos before sending', async () => {
    const wrapper = await render()
    await wrapper.find('#vital-temperature_c').setValue('394')
    await wrapper.findAll('form')[0]!.trigger('submit')
    expect(api.recordVitals).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Must be between 30 and 45')
  })

  it('requires a reason to override the suggestion, then completes triage', async () => {
    vi.mocked(api.completeTriage).mockResolvedValue(
      visit({ triage: { ...visit().triage, status: 'done', priority: 'urgent', suggested_priority: 'emergency' } }),
    )
    const wrapper = await render(visit({ latest_vitals: reading, triage: { ...visit().triage, suggested_priority: 'emergency', latest_vitals_at: reading.recorded_at } }))

    await wrapper.find('input[value="urgent"]').setValue(true)
    const decide = wrapper.find('form.decide')
    await decide.trigger('submit')
    expect(api.completeTriage).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Give a reason')

    await wrapper.find('#override-reason').setValue('Saturation improved on recheck')
    await decide.trigger('submit')
    await flushPromises()
    expect(api.completeTriage).toHaveBeenCalledWith('01visit', { priority: 'urgent', override_reason: 'Saturation improved on recheck' })
    expect(wrapper.text()).toContain("now in the doctor's queue")
  })

  it('confirms the suggested priority without a reason', async () => {
    vi.mocked(api.completeTriage).mockResolvedValue(visit({ triage: { ...visit().triage, status: 'done', priority: 'emergency' } }))
    const wrapper = await render(visit({ latest_vitals: reading, triage: { ...visit().triage, suggested_priority: 'emergency', latest_vitals_at: reading.recorded_at } }))
    await wrapper.find('form.decide').trigger('submit')
    await flushPromises()
    expect(api.completeTriage).toHaveBeenCalledWith('01visit', { priority: 'emergency' })
  })
})
