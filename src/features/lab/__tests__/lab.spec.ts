import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { LabOrder, LabParameter, LabScanResult, LabTest } from '@/api/lab'
import { buildResults, flagTone } from '@/domain/lab'
import { stepperModel } from '@/domain/workflows'
import { useAuthStore } from '@/stores/auth'
import LabOrderView from '../LabOrderView.vue'
import LabPatientCheck from '../LabPatientCheck.vue'
import PatientLabSection from '../PatientLabSection.vue'

vi.mock('@/api/lab', () => ({
  listLabTests: vi.fn<typeof import('@/api/lab').listLabTests>(),
  listLabOrders: vi.fn<typeof import('@/api/lab').listLabOrders>(),
  getLabOrder: vi.fn<typeof import('@/api/lab').getLabOrder>(),
  createLabOrder: vi.fn<typeof import('@/api/lab').createLabOrder>(),
  listPatientLabOrders: vi.fn<typeof import('@/api/lab').listPatientLabOrders>(),
  labScan: vi.fn<typeof import('@/api/lab').labScan>(),
  collectSamples: vi.fn<typeof import('@/api/lab').collectSamples>(),
  recordLabResults: vi.fn<typeof import('@/api/lab').recordLabResults>(),
  cancelLabOrder: vi.fn<typeof import('@/api/lab').cancelLabOrder>(),
}))
vi.mock('@/api/tags', () => ({
  listPatientVisits: vi.fn<typeof import('@/api/tags').listPatientVisits>(),
}))
vi.mock('qrcode', () => ({ default: { toString: vi.fn<(v: string) => Promise<string>>(async (v) => `<svg data-value="${v}"></svg>`) } }))
const api = await import('@/api/lab')
const tagsApi = await import('@/api/tags')

// Fictional data only.
const patient = { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', gender: 'female', age: 36 }

const FBC: LabTest = {
  code: 'FBC', name: 'Full blood count', section: 'haematology', specimen_type: 'blood', turnaround_minutes: 60, instructions: null,
  parameters: [
    { code: 'HB', name: 'Haemoglobin', value_type: 'numeric', unit: 'g/dL', reference_range: '12–17.5', choices: null },
    { code: 'WBC', name: 'White cells', value_type: 'numeric', unit: '×10⁹/L', reference_range: '4–11', choices: null },
  ],
}

function order(overrides: Partial<LabOrder> = {}): LabOrder {
  return {
    id: '01order', order_no: 'LAB-000123', status: 'ordered', priority: 'urgent', clinical_notes: 'Fever 3 days',
    patient, visit: { id: '01visit', visit_no: 'V-000042', location: null }, ordered_by: 'Dr. Demo',
    ordered_at: '2026-11-30T09:30:00+03:00', collected_at: null, completed_at: null, cancelled_at: null, cancellation_reason: null,
    has_abnormal: false, has_critical: false,
    items: [{ id: '01item', test: { code: 'FBC', name: 'Full blood count', specimen_type: 'blood', section: 'haematology' }, status: 'pending',
      specimen_label: null, resulted_at: null, resulted_by: null, result_notes: null, has_abnormal: false, has_critical: false, results: [] }],
    allowed_actions: ['collect', 'cancel'],
    ...overrides,
  }
}

function scan(overrides: Partial<LabScanResult> = {}): LabScanResult {
  return {
    match: true, tag: { code: 'GNH-TAG-000016', status: 'assigned' },
    patient: { ...patient, date_of_birth: '1990-01-01' },
    order: { id: '01order', order_no: 'LAB-000123', status: 'ordered' }, open_orders: [], alerts: [],
    ...overrides,
  }
}

function router() {
  const stub = { template: '<div />' }
  return createRouter({ history: createMemoryHistory(), routes: [
    { path: '/', name: 'lab-worklist', component: stub },
    { path: '/lab/orders/:id', name: 'lab-order', component: stub },
  ] })
}

async function scanIn(wrapper: ReturnType<typeof mount>, prefix: string, value = 'GNH-TAG-000016') {
  const input = wrapper.find(`#${prefix}-value`)
  await input.setValue(value)
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

const button = (wrapper: ReturnType<typeof mount>, text: string) => wrapper.findAll('button').find((b) => b.text().startsWith(text))

beforeEach(() => {
  setActivePinia(createPinia())
  for (const fn of Object.values(api)) vi.mocked(fn).mockReset()
  vi.mocked(tagsApi.listPatientVisits).mockReset()
})
afterEach(() => vi.useRealTimers())

describe('lab helpers', () => {
  const params: LabParameter[] = [
    ...FBC.parameters,
    { code: 'RESULT', name: 'Result', value_type: 'choice', unit: null, reference_range: null, choices: ['Negative', 'Positive'] },
  ]

  it('needs every value, accepts a decimal comma and checks choices', () => {
    expect(buildResults(params, { HB: '10,9', WBC: '', RESULT: 'Maybe' })).toEqual({
      results: { HB: '10.9' },
      problems: { WBC: 'required', RESULT: 'choice' },
    })
    expect(buildResults(params, { HB: 'ten', WBC: '7', RESULT: 'Negative' }).problems).toEqual({ HB: 'number' })
  })

  it('colours flags: critical red, out of range amber', () => {
    expect(flagTone('critical_high')).toBe('alert')
    expect(flagTone('low')).toBe('warning')
    expect(flagTone('abnormal')).toBe('warning')
    expect(flagTone('normal')).toBe('success')
  })

  it("shows the backend's lab order states on the stepper, cancelled off the path", () => {
    expect(stepperModel('labOrder', 'in_progress').steps.map((s) => s.state)).toEqual(['done', 'done', 'current', 'upcoming'])
    expect(stepperModel('labOrder', 'cancelled').offPath).toBe('exception')
  })
})

describe('LabPatientCheck', () => {
  it('asks staff to confirm name and DOB even when the card matches', async () => {
    vi.mocked(api.labScan).mockResolvedValue(scan())
    const wrapper = mount(LabPatientCheck, { props: { orderId: '01order', idPrefix: 't' } })
    await scanIn(wrapper, 't')
    expect(api.labScan).toHaveBeenCalledWith('GNH-TAG-000016', '01order')
    expect(wrapper.emitted('confirmed')).toBeUndefined()
    await button(wrapper, 'Yes, name and date of birth match')!.trigger('click')
    expect(wrapper.emitted('confirmed')![0]).toEqual([{ value: 'GNH-TAG-000016', result: scan() }])
  })

  it('stops on a wrong patient, an unlinked or void card, or an unknown card', async () => {
    const wrong = scan({ match: false, alerts: [{ level: 'danger', message: 'WRONG PATIENT: this wristband belongs to someone else.' }] })
    vi.mocked(api.labScan).mockResolvedValueOnce(wrong)
    let wrapper = mount(LabPatientCheck, { props: { orderId: '01order', idPrefix: 't' } })
    await scanIn(wrapper, 't')
    expect(wrapper.find('.blocked').text()).toContain('WRONG PATIENT')
    expect(button(wrapper, 'Yes, name')).toBeUndefined()

    vi.mocked(api.labScan).mockResolvedValueOnce(scan({ match: null, patient: null, order: null, alerts: [] }))
    wrapper = mount(LabPatientCheck, { props: { idPrefix: 't' } })
    await scanIn(wrapper, 't')
    expect(wrapper.find('.blocked').text()).toContain('could not be confirmed')

    vi.mocked(api.labScan).mockRejectedValueOnce(new ApiError('not_found', 404))
    wrapper = mount(LabPatientCheck, { props: { idPrefix: 't' } })
    await scanIn(wrapper, 't')
    expect(wrapper.text()).toContain('This card is not registered.')
    expect(wrapper.emitted('confirmed')).toBeUndefined()
  })
})

describe('LabOrderView', () => {
  it('collects samples only after the card check and confirmation, sending the scan', async () => {
    vi.mocked(api.getLabOrder).mockResolvedValue(order())
    vi.mocked(api.labScan).mockResolvedValue(scan())
    const collected = order({
      status: 'sample_collected', allowed_actions: ['record_results', 'cancel'],
      items: [{ ...order().items![0]!, status: 'collected', specimen_label: 'LAB-000123-1' }],
    })
    vi.mocked(api.collectSamples).mockResolvedValue(collected)
    vi.mocked(api.listLabTests).mockResolvedValue([FBC])
    const wrapper = mount(LabOrderView, { props: { id: '01order' }, global: { plugins: [router()] } })
    await flushPromises()

    expect(button(wrapper, 'Collect')).toBeUndefined()
    await scanIn(wrapper, 'lab-collect')
    await button(wrapper, 'Yes, name')!.trigger('click')
    await button(wrapper, 'Collect 1 sample(s)')!.trigger('click')
    await flushPromises()
    expect(api.collectSamples).toHaveBeenCalledWith('01order', { scan_value: 'GNH-TAG-000016' })
    expect(wrapper.text()).toContain('LAB-000123-1')
    expect(wrapper.find('.label-print .qr svg').attributes('data-value')).toBe('LAB-000123-1')
  })

  it('checks result values, then shows the critical warning from the backend', async () => {
    const collected = order({
      status: 'sample_collected', allowed_actions: ['record_results'],
      items: [{ ...order().items![0]!, status: 'collected', specimen_label: 'LAB-000123-1' }],
    })
    vi.mocked(api.getLabOrder).mockResolvedValue(collected)
    vi.mocked(api.listLabTests).mockResolvedValue([FBC])
    const resulted = order({
      status: 'completed', has_critical: true, allowed_actions: [],
      items: [{ ...collected.items![0]!, status: 'resulted', has_critical: true, results: [
        { parameter: 'HB', name: 'Haemoglobin', value: '5.1', unit: 'g/dL', reference_range: '12–17.5', flag: 'critical_low' },
        { parameter: 'WBC', name: 'White cells', value: '7', unit: '×10⁹/L', reference_range: '4–11', flag: 'normal' },
      ] }],
    })
    vi.mocked(api.recordLabResults).mockResolvedValue(resulted)
    const wrapper = mount(LabOrderView, { props: { id: '01order' }, global: { plugins: [router()] } })
    await flushPromises()

    await wrapper.find('#r-01item-HB').setValue('5,1')
    await wrapper.find('form.result-form').trigger('submit')
    expect(api.recordLabResults).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Enter a result.')

    await wrapper.find('#r-01item-WBC').setValue('7')
    await wrapper.find('form.result-form').trigger('submit')
    await flushPromises()
    expect(api.recordLabResults).toHaveBeenCalledWith('01item', { HB: '5.1', WBC: '7' }, undefined)
    expect(wrapper.find('.critical-banner').text()).toBe('CRITICAL result. Inform Dr. Demo immediately.')
    expect(wrapper.text()).toContain('Critical low')
  })

  it('cancels only with a reason and shows no actions the API does not allow', async () => {
    vi.mocked(api.getLabOrder).mockResolvedValue(order())
    vi.mocked(api.cancelLabOrder).mockResolvedValue(order({ status: 'cancelled', allowed_actions: [] }))
    const wrapper = mount(LabOrderView, { props: { id: '01order' }, global: { plugins: [router()] } })
    await flushPromises()
    await button(wrapper, 'Cancel order')!.trigger('click')
    const go = wrapper.find('.confirm-panel button.danger')
    expect(go.attributes('disabled')).toBeDefined()
    await wrapper.find('#cancel-reason').setValue('Duplicate order')
    await wrapper.find('.confirm-panel').trigger('submit')
    await flushPromises()
    expect(api.cancelLabOrder).toHaveBeenCalledWith('01order', 'Duplicate order')
    expect(button(wrapper, 'Cancel order')).toBeUndefined()
    expect(wrapper.find('#collect-title').exists()).toBe(false)
  })
})

describe('PatientLabSection', () => {
  it('lets a doctor order tests on the open visit', async () => {
    useAuthStore().permissions = ['lab_orders.view', 'lab_orders.create', 'visits.view']
    vi.mocked(api.listPatientLabOrders).mockResolvedValue([])
    vi.mocked(tagsApi.listPatientVisits).mockResolvedValue([{ id: '01visit', status: 'active' } as import('@/api/tags').Visit])
    vi.mocked(api.listLabTests).mockResolvedValue([FBC])
    vi.mocked(api.createLabOrder).mockResolvedValue(order())
    const wrapper = mount(PatientLabSection, { props: { patientId: '01pat' }, global: { plugins: [router()] } })
    await flushPromises()
    await button(wrapper, 'Order lab tests')!.trigger('click')
    await flushPromises()
    await wrapper.find('form.order-form').trigger('submit')
    expect(wrapper.text()).toContain('Choose at least one test.')
    await wrapper.find('input[value="FBC"]').setValue(true)
    await wrapper.find('input[value="urgent"]').setValue(true)
    await wrapper.find('form.order-form').trigger('submit')
    await flushPromises()
    expect(api.createLabOrder).toHaveBeenCalledWith('01visit', { tests: ['FBC'], priority: 'urgent' })
    expect(wrapper.text()).toContain('Lab order LAB-000123 sent to the lab.')
  })

  it('shows results only to staff without ordering rights', async () => {
    useAuthStore().permissions = ['lab_orders.view']
    vi.mocked(api.listPatientLabOrders).mockResolvedValue([order()])
    const wrapper = mount(PatientLabSection, { props: { patientId: '01pat' }, global: { plugins: [router()] } })
    await flushPromises()
    expect(button(wrapper, 'Order lab tests')).toBeUndefined()
    expect(tagsApi.listPatientVisits).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('LAB-000123')
  })
})
