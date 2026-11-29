import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { Patient } from '@/api/patients'
import { useAuthStore } from '@/stores/auth'
import RegisterPatientView from '../RegisterPatientView.vue'

vi.mock('@/api/patients', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/patients')>()),
  getPatient: vi.fn<typeof import('@/api/patients').getPatient>(),
}))
vi.mock('@/api/tags', () => ({
  scanTag: vi.fn<typeof import('@/api/tags').scanTag>(),
  pairTag: vi.fn<typeof import('@/api/tags').pairTag>(),
}))
vi.mock('@/api/registration', () => ({
  searchMatches: vi.fn<typeof import('@/api/registration').searchMatches>(),
  shaConsent: vi.fn<typeof import('@/api/registration').shaConsent>(),
  shaVerify: vi.fn<typeof import('@/api/registration').shaVerify>(),
  registerPatient: vi.fn<typeof import('@/api/registration').registerPatient>(),
  mergePatient: vi.fn<typeof import('@/api/registration').mergePatient>(),
}))

const patientsApi = await import('@/api/patients')
const api = await import('@/api/registration')
const tagsApi = await import('@/api/tags')

// Fictional records only.
function patient(overrides: Partial<Patient> = {}): Patient {
  return {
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
    ...overrides,
  }
}
const existing = patient({ id: '01existing', patient_no: 'GNH-000042', registration_status: 'registered', source: 'staff' })

async function render(query: Record<string, string> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/r/:id', name: 'patient-register', component: RegisterPatientView, props: true },
      { path: '/registration', name: 'registration-queue', component: { template: '<div />' } },
      { path: '/patients/:id', name: 'patient', component: { template: '<div />' } },
      { path: '/appointments/:id', name: 'appointment', component: { template: '<div />' } },
    ],
  })
  await router.push({ name: 'patient-register', params: { id: '01prov' }, query })
  const wrapper = mount(RegisterPatientView, { props: { id: '01prov' }, global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

function button(wrapper: Awaited<ReturnType<typeof render>>['wrapper'], text: string) {
  const found = wrapper.findAll('button').find((b) => b.text().includes(text))
  if (!found) throw new Error(`No button "${text}"`)
  return found
}

describe('RegisterPatientView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().permissions = ['patients.view', 'patients.register', 'patients.merge']
    vi.mocked(patientsApi.getPatient).mockResolvedValue(patient())
    for (const fn of Object.values(api)) vi.mocked(fn).mockReset()
    vi.mocked(api.searchMatches).mockResolvedValue([])
  })

  it('searches for existing records first, using the provisional patient', async () => {
    vi.mocked(api.searchMatches).mockResolvedValue([{ patient: existing, match_score: 100, reasons: ['Same identification number'] }])
    const { wrapper } = await render()
    expect(api.searchMatches).toHaveBeenCalledWith({ patient_id: '01prov' })
    expect(wrapper.find('.match').text()).toContain('GNH-000042')
    expect(wrapper.find('.match').text()).toContain('Same identification number')
    expect(wrapper.find('.score').text()).toBe('100')
  })

  it('merges only after an explicit confirm, then returns to the appointment', async () => {
    vi.mocked(api.searchMatches).mockResolvedValue([{ patient: existing, match_score: 100, reasons: [] }])
    vi.mocked(api.mergePatient).mockResolvedValue(existing)
    const { wrapper, router } = await render({ appointment: '01appt' })

    await button(wrapper, 'This is the same person').trigger('click')
    expect(api.mergePatient).not.toHaveBeenCalled()
    expect(wrapper.find('.confirm-panel').text()).toContain('GNH-000042')

    await button(wrapper, 'Yes, merge now').trigger('click')
    await flushPromises()
    expect(api.mergePatient).toHaveBeenCalledWith('01prov', '01existing')
    expect(router.currentRoute.value.fullPath).toBe('/appointments/01appt')
  })

  it('hides merge without patients.merge', async () => {
    useAuthStore().permissions = ['patients.register']
    vi.mocked(api.searchMatches).mockResolvedValue([{ patient: existing, match_score: 100, reasons: [] }])
    const { wrapper } = await render()
    expect(wrapper.text()).not.toContain('This is the same person')
  })

  it('falls back to manual registration when the patient is not on SHA', async () => {
    vi.mocked(api.shaConsent).mockRejectedValue(new ApiError('not_found', 404))
    const { wrapper } = await render()
    await button(wrapper, 'Continue').trigger('click')
    await wrapper.find('#sha-number').setValue('12345670')
    await wrapper.find('form.grid').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('No SHA member was found')

    await button(wrapper, 'Register manually').trigger('click')
    expect(wrapper.text()).toContain('Not verified with SHA')
    expect((wrapper.find('#kyc-id-number').element as HTMLInputElement).value).toBe('12345670')
  })

  it('offers a merge when the ID already belongs to another record', async () => {
    vi.mocked(api.shaConsent).mockResolvedValue({ existing_patient: existing })
    const { wrapper } = await render()
    await button(wrapper, 'Continue').trigger('click')
    await wrapper.find('#sha-number').setValue('12345678')
    await wrapper.find('form.grid').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('This ID already belongs to GNH-000042')
    expect(wrapper.text()).toContain('This is the same person')
  })

  it('registers with SHA details after the code is verified', async () => {
    vi.mocked(api.shaConsent).mockResolvedValue({ request_id: '01req', masked_phone: '2547•••••791', expires_at: '2026-11-30T08:05:00+03:00' })
    vi.mocked(api.shaVerify).mockResolvedValue({
      request_id: '01req',
      valid_until: '2026-11-30T08:32:00+03:00',
      member: {
        cr_number: 'CR0000000001',
        first_name: 'Demo',
        middle_name: null,
        last_name: 'Patient',
        gender: 'female',
        date_of_birth: '1990-04-12',
        phone: '254712000001',
        identification: { type: 'national_id', number: '12345678' },
        county: 'Nairobi',
        sub_county: null,
        membership: { status: 'active', scheme: 'SHIF', member_type: 'principal', registered_on: null },
      },
    })
    vi.mocked(api.registerPatient).mockResolvedValue(patient({ registration_status: 'registered' }))
    const { wrapper, router } = await render()
    await button(wrapper, 'Continue').trigger('click')
    await wrapper.find('#sha-number').setValue('12345678')
    await wrapper.find('form.grid').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Code sent to 2547•••••791')
    await wrapper.find('#sha-otp').setValue('123456')
    await wrapper.find('form.grid').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.sha-card').text()).toContain('CR0000000001')

    await button(wrapper, 'Details confirmed').trigger('click')
    expect(wrapper.text()).toContain('Verified with SHA')
    await wrapper.find('#kyc-kin-name').setValue('Demo Relative')
    await wrapper.find('#kyc-kin-phone').setValue('0722 000 002')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(vi.mocked(api.registerPatient).mock.calls[0]?.[1]).toMatchObject({ method: 'sha', sha_request_id: '01req' })
    expect(router.currentRoute.value.fullPath).toBe('/patients/01prov')
  })

  it('front office can link a pass card straight after registering (opening a visit)', async () => {
    useAuthStore().permissions = ['patients.view', 'patients.register', 'tags.assign', 'tags.scan', 'visits.open']
    vi.mocked(tagsApi.scanTag).mockResolvedValue({ tag: { id: '01card', code: 'GNH-TAG-000300', status: 'available', has_rfid: false }, patient: null, visit: null, appointments_today: [], alerts: [] })
    vi.mocked(tagsApi.pairTag).mockResolvedValue({ id: '01card', code: 'GNH-TAG-000300', status: 'assigned', has_rfid: false })
    vi.mocked(api.shaConsent).mockResolvedValue({ request_id: '01req', masked_phone: '2547•••••791', expires_at: '2026-11-30T08:05:00+03:00' })
    vi.mocked(api.shaVerify).mockResolvedValue({
      request_id: '01req',
      valid_until: '2026-11-30T08:32:00+03:00',
      member: {
        cr_number: 'CR0000000001',
        first_name: 'Demo',
        middle_name: null,
        last_name: 'Patient',
        gender: 'female',
        date_of_birth: '1990-04-12',
        phone: '254712000001',
        identification: { type: 'national_id', number: '12345678' },
        county: 'Nairobi',
        sub_county: null,
        membership: { status: 'active', scheme: 'SHIF', member_type: 'principal', registered_on: null },
      },
    })
    vi.mocked(api.registerPatient).mockResolvedValue(patient({ registration_status: 'registered' }))
    const { wrapper, router } = await render()
    await button(wrapper, 'Continue').trigger('click')
    await wrapper.find('#sha-number').setValue('12345678')
    await wrapper.find('form.grid').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Code sent to 2547•••••791')
    await wrapper.find('#sha-otp').setValue('123456')
    await wrapper.find('form.grid').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.sha-card').text()).toContain('CR0000000001')

    await button(wrapper, 'Details confirmed').trigger('click')
    expect(wrapper.text()).toContain('Verified with SHA')
    await wrapper.find('#kyc-kin-name').setValue('Demo Relative')
    await wrapper.find('#kyc-kin-phone').setValue('0722 000 002')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    // Stays on the page and offers the card first.
    expect(router.currentRoute.value.name).toBe('patient-register')
    expect(wrapper.text()).toContain('Give the patient a pass card')
    const input = wrapper.find('#link-value')
    await input.setValue('GNH-TAG-000300')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    const confirm = wrapper.findAll('button').find((b) => b.text().startsWith('Link'))
    if (confirm) await confirm.trigger('click')
    await flushPromises()
    expect(tagsApi.pairTag).toHaveBeenCalledWith({ value: 'GNH-TAG-000300', patient_id: '01prov', open_visit: true })
    expect(wrapper.text()).toContain("Card GNH-TAG-000300 is linked to this patient's visit.")
    await button(wrapper, 'Open the patient record').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/patients/01prov')
  })

  it('on a 409 (ID registered elsewhere) goes back to the matches for that ID', async () => {
    vi.mocked(api.registerPatient).mockRejectedValue(new ApiError('conflict', 409))
    const { wrapper } = await render()
    await button(wrapper, 'Continue').trigger('click')
    await button(wrapper, 'Register without SHA').trigger('click')
    await wrapper.find('#kyc-id-type').setValue('national_id')
    await wrapper.find('#kyc-id-number').setValue('12345678')
    await wrapper.find('#kyc-county').setValue('Nairobi')
    await wrapper.find('#kyc-kin-name').setValue('Demo Relative')
    await wrapper.find('#kyc-kin-phone').setValue('0722 000 002')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(api.searchMatches).toHaveBeenLastCalledWith({
      patient_id: '01prov',
      identification_type: 'national_id',
      identification_number: '12345678',
    })
    expect(wrapper.text()).toContain('Another record is already registered with this ID')
  })
})
