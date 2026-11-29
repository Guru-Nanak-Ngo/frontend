import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { Patient } from '@/api/patients'
import { useAuthStore } from '@/stores/auth'
import PatientDetailView from '../PatientDetailView.vue'
import PatientFormView from '../PatientFormView.vue'

vi.mock('@/api/patients', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/patients')>()),
  createPatient: vi.fn<typeof import('@/api/patients').createPatient>(),
  getPatient: vi.fn<typeof import('@/api/patients').getPatient>(),
  updatePatient: vi.fn<typeof import('@/api/patients').updatePatient>(),
  archivePatient: vi.fn<typeof import('@/api/patients').archivePatient>(),
}))

const api = await import('@/api/patients')

// Fictional record only.
const demo: Patient = {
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
  national_id: '12345678',
  address: null,
  next_of_kin: { name: null, phone: null, relationship: null },
  source: 'staff',
  has_portal_account: false,
  created_at: null,
  updated_at: null,
}

function router() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/patients', name: 'patients', component: { template: '<div />' } },
      { path: '/patients/new', name: 'patient-new', component: PatientFormView },
      { path: '/patients/:id', name: 'patient', component: { template: '<div />' } },
      { path: '/patients/:id/edit', name: 'patient-edit', component: { template: '<div />' } },
      { path: '/audit', name: 'admin-audit-logs', component: { template: '<div />' } },
    ],
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.mocked(api.createPatient).mockReset()
  vi.mocked(api.getPatient).mockReset()
  const auth = useAuthStore()
  auth.roles = ['receptionist']
  auth.permissions = ['patients.view', 'patients.create', 'patients.update']
})

describe('PatientFormView (register)', () => {
  async function fillAndSubmit(wrapper: ReturnType<typeof mount>) {
    await wrapper.find('#patient-first_name').setValue('Demo')
    await wrapper.find('#patient-last_name').setValue('Patient')
    await wrapper.find('#patient-phone').setValue('0712 000 001')
    await wrapper.find('#patient-date_of_birth').setValue('1990-04-12')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
  }

  it('offers the existing record on a duplicate instead of a generic error', async () => {
    vi.mocked(api.createPatient).mockRejectedValue(
      new ApiError('conflict', 409, null, { existing_patient_id: ['01existing'], existing_patient_no: ['GNH-000077'] }),
    )
    const wrapper = mount(PatientFormView, { global: { plugins: [router()] } })
    await flushPromises()
    await fillAndSubmit(wrapper)

    expect(api.createPatient).toHaveBeenCalledWith(
      expect.objectContaining({ first_name: 'Demo', phone: '254712000001', date_of_birth: '1990-04-12', source: 'staff' }),
    )
    const panel = wrapper.find('.duplicate')
    expect(panel.text()).toContain('GNH-000077')
    expect(panel.find('a').attributes('href')).toBe('/patients/01existing')
    expect(panel.text()).toContain('does not merge')
    expect(wrapper.find('.api-error').exists()).toBe(false)
  })

  it('opens the new record straight away for staff who cannot link cards', async () => {
    vi.mocked(api.createPatient).mockResolvedValue(demo)
    const r = router()
    await r.push('/patients/new')
    const wrapper = mount(PatientFormView, { global: { plugins: [r] } })
    await flushPromises()
    await fillAndSubmit(wrapper)
    expect(r.currentRoute.value.fullPath).toBe('/patients/01patient')
  })

  it('front office is offered a pass card before opening the new record', async () => {
    useAuthStore().permissions = ['patients.view', 'patients.create', 'tags.assign', 'tags.scan', 'visits.open']
    vi.mocked(api.createPatient).mockResolvedValue(demo)
    const r = router()
    await r.push('/patients/new')
    const wrapper = mount(PatientFormView, { global: { plugins: [r] } })
    await flushPromises()
    await fillAndSubmit(wrapper)
    expect(r.currentRoute.value.fullPath).toBe('/patients/new')
    expect(wrapper.text()).toContain('Registered. Patient number GNH-000123.')
    expect(wrapper.find('#link-value').exists()).toBe(true)
    await wrapper.findAll('button').find((b) => b.text() === 'Skip for now')!.trigger('click')
    await flushPromises()
    expect(r.currentRoute.value.fullPath).toBe('/patients/01patient')
  })

  it('validates before sending and warns when the date of birth is missing', async () => {
    const wrapper = mount(PatientFormView, { global: { plugins: [router()] } })
    await flushPromises()
    expect(wrapper.text()).toContain('Without it the system cannot check')
    await wrapper.find('#patient-phone').setValue('+919800000003')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(api.createPatient).not.toHaveBeenCalled()
    expect(wrapper.find('#patient-phone-error').text()).toContain('Kenyan mobile')
  })
})

describe('PatientDetailView', () => {
  it('shows the banner and masks the national ID until revealed', async () => {
    vi.mocked(api.getPatient).mockResolvedValue(demo)
    const wrapper = mount(PatientDetailView, { props: { id: '01patient' }, global: { plugins: [router()] } })
    await flushPromises()

    expect(wrapper.find('.patient-banner').text()).toContain('Demo Patient')
    expect(wrapper.find('.patient-banner').text()).toContain('GNH-000123')
    expect(wrapper.text()).toContain('0712 000 001')
    expect(wrapper.text()).not.toContain('12345678')
    expect(wrapper.text()).toContain('•••••678')

    await wrapper.findAll('button').find((b) => b.text() === 'Show')!.trigger('click')
    expect(wrapper.text()).toContain('12345678')
  })

  it('hides archive without patients.delete', async () => {
    vi.mocked(api.getPatient).mockResolvedValue(demo)
    const wrapper = mount(PatientDetailView, { props: { id: '01patient' }, global: { plugins: [router()] } })
    await flushPromises()
    expect(wrapper.text()).not.toContain('Archive this record')
  })
})
