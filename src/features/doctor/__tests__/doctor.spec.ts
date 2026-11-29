import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Appointment } from '@/api/appointments'
import type { Consultation, DoctorQueueEntry } from '@/api/consultations'
import { useAuthStore } from '@/stores/auth'
import ConsultationView from '../ConsultationView.vue'
import DoctorQueueView from '../DoctorQueueView.vue'
import PrescribeForm from '../PrescribeForm.vue'

vi.mock('@/api/consultations', () => ({
  getDoctorQueue: vi.fn<typeof import('@/api/consultations').getDoctorQueue>(),
  getAppointmentConsultation: vi.fn<typeof import('@/api/consultations').getAppointmentConsultation>(),
  getConsultation: vi.fn<typeof import('@/api/consultations').getConsultation>(),
  confirmConsent: vi.fn<typeof import('@/api/consultations').confirmConsent>(),
  addTranscript: vi.fn<typeof import('@/api/consultations').addTranscript>(),
  runSessionAction: vi.fn<typeof import('@/api/consultations').runSessionAction>(),
  saveNotes: vi.fn<typeof import('@/api/consultations').saveNotes>(),
  signConsultation: vi.fn<typeof import('@/api/consultations').signConsultation>(),
}))
vi.mock('@/api/appointments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/appointments')>()),
  runAppointmentAction: vi.fn<typeof import('@/api/appointments').runAppointmentAction>(),
}))
vi.mock('@/api/pharmacy', () => ({
  listDrugs: vi.fn<typeof import('@/api/pharmacy').listDrugs>(),
  createPrescription: vi.fn<typeof import('@/api/pharmacy').createPrescription>(),
  getPrescriptionDraft: vi.fn<typeof import('@/api/pharmacy').getPrescriptionDraft>(),
  listVisitPrescriptions: vi.fn<typeof import('@/api/pharmacy').listVisitPrescriptions>(async () => []),
}))
vi.mock('@/api/tags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/tags')>()),
  listPatientVisits: vi.fn<typeof import('@/api/tags').listPatientVisits>(async () => [
    { id: '01visit', visit_no: 'V-000042', type: 'outpatient', status: 'active', location: null, department: null, practitioner: null, opened_at: null, closed_at: null, active_tags: [], allowed_actions: [] },
  ]),
}))
vi.mock('@/api/lab', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/lab')>()),
  listPatientLabOrders: vi.fn<typeof import('@/api/lab').listPatientLabOrders>(async () => []),
}))

const consultationsApi = vi.mocked(await import('@/api/consultations'))
const appointmentsApi = vi.mocked(await import('@/api/appointments'))
const pharmacyApi = vi.mocked(await import('@/api/pharmacy'))

// Fictional data only.
function appointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: '01appt',
    reference: 'APT-TEST01',
    status: { value: 'checked_in', label: 'Checked in' },
    start_at: '2099-01-05T09:00:00+03:00',
    end_at: '2099-01-05T09:30:00+03:00',
    visit_type: { value: 'new', label: 'New' },
    reason: null,
    channel: 'staff',
    queue_number: 3,
    patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', phone: '254712000001', gender: 'female', age: 36 },
    fee: { amount: 0, currency: 'KES', payment_status: 'not_required', payment_due_at: null },
    reschedule_count: 0,
    cancellation_reason: null,
    rejection_reason: null,
    checked_in_at: '2099-01-05T08:50:00+03:00',
    started_at: null,
    completed_at: null,
    allowed_actions: ['start'],
    created_at: null,
    ...overrides,
  }
}

function entry(overrides: Partial<DoctorQueueEntry> = {}): DoctorQueueEntry {
  return {
    appointment: appointment(),
    triage: {
      status: 'done', priority: 'urgent', suggested_priority: 'urgent', override_reason: null, chief_complaint: 'Fever',
      triaged_at: null, early_warning_score: 3, warning_level: 'low_medium', flags: [], latest_vitals_at: null,
    },
    lab: null,
    ...overrides,
  }
}

function consultation(overrides: Partial<Consultation> = {}): Consultation {
  return {
    id: '01cons',
    status: 'draft_ready',
    language: 'en-KE',
    appointment: { id: '01appt', reference: 'APT-TEST01', start_at: '2099-01-05T09:00:00+03:00', status: 'in_progress' },
    patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', gender: 'female', age: 36 },
    practitioner: { id: '01doc', name: 'Dr. Demo' },
    context: { visit_no: 'V-000042', triage: null, latest_vitals: null },
    consent: { confirmed: true, confirmed_at: null },
    started_at: '2099-01-05T09:05:00+03:00',
    ended_at: null,
    transcript: { text: '', segments: [] },
    draft_notes: {
      chief_complaint: 'Fever', history_of_present_illness: null, examination: null, assessment: null,
      diagnoses: [], plan: null, medications: [], investigations: [], follow_up: null, patient_advice: null,
      red_flags: ['Temperature 38.6 °C'], missing_information: ['Duration not documented'],
    },
    final_notes: null,
    ai: { model: 'claude-opus-5-5', generated_at: null, error: null },
    signed: null,
    allowed_actions: ['edit_notes', 'generate_draft', 'sign'],
    ...overrides,
  }
}

async function mountWithRouter(component: unknown, path = '/doctor') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/doctor', name: 'doctor-queue', component: { template: '<div />' } },
      { path: '/consultations/:id', name: 'consultation', component: { template: '<div />' } },
      { path: '/patients/:id', name: 'patient', component: { template: '<div />' } },
      { path: '/lab/:id', name: 'lab-order', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  const wrapper = mount(component as never, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  useAuthStore().permissions = [
    'consultations.view', 'consultations.conduct', 'appointments.start', 'visits.view',
    'prescriptions.create', 'prescriptions.view', 'lab_orders.view', 'lab_orders.create',
  ]
})

describe('DoctorQueueView', () => {
  it('shows priority, NEWS2 and a red critical lab marker, asking for my own list', async () => {
    consultationsApi.getDoctorQueue.mockResolvedValue({
      queue: [entry({ lab: { open: 0, ready: 1, results_ready: true, critical: true, latest_completed_at: null } })],
      awaiting_triage: [entry({ appointment: appointment({ id: '02appt', queue_number: 4 }), triage: null })],
    })
    const { wrapper } = await mountWithRouter(DoctorQueueView)
    expect(consultationsApi.getDoctorQueue).toHaveBeenCalledWith(expect.objectContaining({ mine: true }), expect.any(AbortSignal))
    expect(wrapper.text()).toContain('Urgent')
    expect(wrapper.text()).toContain('NEWS2 3')
    expect(wrapper.text()).toContain('Lab: CRITICAL result')
    expect(wrapper.find('.entry.critical').exists()).toBe(true)
    expect(wrapper.text()).toContain('Checked in, awaiting triage (1)')
  })

  it('starts the consultation and opens it', async () => {
    consultationsApi.getDoctorQueue.mockResolvedValue({ queue: [entry()], awaiting_triage: [] })
    appointmentsApi.runAppointmentAction.mockResolvedValue(appointment({ status: { value: 'in_progress', label: 'In progress' } }))
    consultationsApi.getAppointmentConsultation.mockResolvedValue(consultation())
    const { wrapper, router } = await mountWithRouter(DoctorQueueView)
    await wrapper.findAll('button').find((b) => b.text() === 'Start consultation')!.trigger('click')
    await flushPromises()
    expect(appointmentsApi.runAppointmentAction).toHaveBeenCalledWith('01appt', 'start')
    expect(router.currentRoute.value.fullPath).toBe('/consultations/01cons')
  })

  it('does not offer to start without the permission', async () => {
    useAuthStore().permissions = ['consultations.view']
    consultationsApi.getDoctorQueue.mockResolvedValue({ queue: [entry()], awaiting_triage: [] })
    const { wrapper } = await mountWithRouter(DoctorQueueView)
    expect(wrapper.findAll('button').some((b) => b.text() === 'Start consultation')).toBe(false)
  })
})

describe('ConsultationView', () => {
  it('shows AI red flags and missing information, and labels the draft', async () => {
    consultationsApi.getConsultation.mockResolvedValue(consultation())
    const { wrapper } = await mountWithRouter(ConsultationView, '/consultations/01cons')
    expect(wrapper.text()).toContain('AI draft')
    expect(wrapper.text()).toContain('Temperature 38.6 °C')
    expect(wrapper.text()).toContain('Duration not documented')
  })

  it('refuses to sign without an assessment or plan', async () => {
    consultationsApi.getConsultation.mockResolvedValue(consultation())
    const { wrapper } = await mountWithRouter(ConsultationView, '/consultations/01cons')
    await wrapper.findAll('button').find((b) => b.text() === 'Sign notes')!.trigger('click')
    expect(consultationsApi.signConsultation).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Add at least an assessment or a plan before signing.')
  })

  it('saves edits, then signs and completes the appointment after confirmation', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    consultationsApi.getConsultation.mockResolvedValue(consultation())
    consultationsApi.saveNotes.mockImplementation(async (_id, notes) => consultation({ draft_notes: { ...consultation().draft_notes!, ...notes } }))
    consultationsApi.signConsultation.mockResolvedValue(consultation({ status: 'signed', allowed_actions: [], signed: { by: 'Dr. Demo', at: '2099-01-05T09:30:00+03:00' } }))
    const { wrapper } = await mountWithRouter(ConsultationView, '/consultations/01cons')
    await wrapper.find('#cn-assessment').setValue('Viral pharyngitis')
    await wrapper.findAll('button').find((b) => b.text() === 'Sign notes')!.trigger('click')
    await flushPromises()
    expect(consultationsApi.saveNotes).toHaveBeenCalledWith('01cons', expect.objectContaining({ assessment: 'Viral pharyngitis' }))
    expect(consultationsApi.signConsultation).toHaveBeenCalledWith('01cons', true)
    expect(wrapper.text()).toContain('Notes signed.')
  })

  it('asks for consent before typing notes, then polls while Claude drafts', async () => {
    vi.useFakeTimers()
    consultationsApi.getConsultation
      .mockResolvedValueOnce(consultation({ status: 'awaiting_consent', draft_notes: null, allowed_actions: ['confirm_consent'] }))
      .mockResolvedValueOnce(consultation({ status: 'draft_ready' }))
    consultationsApi.confirmConsent.mockResolvedValue(consultation({ status: 'recording', draft_notes: null, allowed_actions: ['add_text', 'pause', 'stop', 'generate_draft'] }))
    consultationsApi.runSessionAction.mockResolvedValue(consultation({ status: 'processing', draft_notes: null, allowed_actions: [] }))
    const { wrapper } = await mountWithRouter(ConsultationView, '/consultations/01cons')
    expect(wrapper.text()).toContain('Has the patient agreed')
    await wrapper.findAll('button').find((b) => b.text() === 'Yes, the patient agrees')!.trigger('click')
    await flushPromises()
    expect(consultationsApi.confirmConsent).toHaveBeenCalledWith('01cons', 'en-KE')
    expect(wrapper.find('#cs-typed').exists()).toBe(true)

    await wrapper.findAll('button').find((b) => b.text() === 'Stop consultation')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Claude is writing the draft notes')
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()
    expect(wrapper.text()).toContain('Review and sign the notes')
    vi.useRealTimers()
  })

  it('shows signed notes read-only', async () => {
    consultationsApi.getConsultation.mockResolvedValue(
      consultation({
        status: 'signed',
        allowed_actions: [],
        signed: { by: 'Dr. Demo', at: '2099-01-05T09:30:00+03:00' },
        final_notes: { ...consultation().draft_notes!, assessment: 'Viral pharyngitis', diagnoses: [{ description: 'Pharyngitis', icd10: 'J02.9', certainty: 'confirmed' }] },
      }),
    )
    const { wrapper } = await mountWithRouter(ConsultationView, '/consultations/01cons')
    expect(wrapper.find('#cn-assessment').exists()).toBe(false)
    expect(wrapper.text()).toContain('Signed by Dr. Demo')
    expect(wrapper.text()).toContain('Pharyngitis (J02.9)')
  })
})

describe('PrescribeForm', () => {
  const amox = {
    code: 'AMOX500', name: 'Amoxicillin', generic_name: null, form: 'capsule', strength: '500mg', display_name: 'Amoxicillin 500mg capsule',
    unit: 'capsule', unit_price: 15, stock_quantity: 585, reorder_level: 100, low_stock: false, in_stock: true, is_active: true,
  }

  it('adds a catalogue drug from search and sends it to the pharmacy', async () => {
    vi.useFakeTimers()
    pharmacyApi.listDrugs.mockResolvedValue({ data: [amox], pagination: null })
    pharmacyApi.createPrescription.mockResolvedValue({ prescription_no: 'RX-000001' } as never)
    const wrapper = mount(PrescribeForm, { props: { visitId: '01visit', consultationId: '01cons' } })
    await wrapper.find('#rx-search').setValue('amox')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(wrapper.text()).toContain('585 in stock')
    await wrapper.find('.result').trigger('click')
    await wrapper.find('#rx-freq-0').setValue('tds')
    await wrapper.find('#rx-days-0').setValue('5')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(pharmacyApi.createPrescription).toHaveBeenCalledWith('01visit', {
      items: [{ drug: 'AMOX500', dose_units: 1, route: 'oral', frequency: 'tds', duration_days: 5 }],
      notes: undefined,
      consultation_id: '01cons',
    })
    expect(wrapper.emitted('done')).toHaveLength(1)
    vi.useRealTimers()
  })

  it('prefills from the consultation notes', async () => {
    pharmacyApi.getPrescriptionDraft.mockResolvedValue({
      consultation_id: '01cons',
      items: [{ from_notes: {}, drug: amox, drug_name: 'Amoxicillin 500mg capsule', dose: '500mg', route: 'oral', frequency: 'tds', duration_days: 5, quantity: 15 }],
    })
    const wrapper = mount(PrescribeForm, { props: { visitId: '01visit', consultationId: '01cons' } })
    await wrapper.findAll('button').find((b) => b.text() === 'Use the consultation notes')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('1 drugs copied from the notes')
    expect((wrapper.find('#rx-qty-0').element as HTMLInputElement).value).toBe('15')
  })
})
