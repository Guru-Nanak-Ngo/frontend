import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { Patient } from '@/api/patients'
import BookAppointmentView from '../BookAppointmentView.vue'

vi.mock('@/api/appointments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/appointments')>()),
  createAppointment: vi.fn<typeof import('@/api/appointments').createAppointment>(),
}))
vi.mock('@/api/patients', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/patients')>()),
  getPatient: vi.fn<typeof import('@/api/patients').getPatient>(),
  listPatients: vi.fn<typeof import('@/api/patients').listPatients>(),
}))
vi.mock('@/api/departments', () => ({
  listDepartments: vi.fn<typeof import('@/api/departments').listDepartments>(async () => [
    { slug: 'general-opd', name: 'General OPD', description: null, is_active: true, is_public: true, default_slot_minutes: 30, sort_order: 1 },
  ]),
}))
vi.mock('@/api/scheduling', () => ({
  listPractitioners: vi.fn<typeof import('@/api/scheduling').listPractitioners>(async () => [
    { id: '01doc', name: 'Dr. Demo', title: 'Dr.', specialty: null, accepts_online_booking: true, is_active: true, department: null },
  ]),
  getAvailability: vi.fn<typeof import('@/api/scheduling').getAvailability>(async () => ({
    timezone: 'Africa/Nairobi',
    days: [{ date: '2099-01-05', slots: [{ start: '2099-01-05T08:00:00+03:00', end: '2099-01-05T08:30:00+03:00', remaining: 1 }] }],
  })),
}))

const appointmentsApi = await import('@/api/appointments')
const patientsApi = await import('@/api/patients')

// Fictional record only.
const demo = {
  id: '01pat',
  patient_no: 'GNH-000123',
  full_name: 'Demo Patient',
  gender: 'female',
  age: 36,
  date_of_birth: '1990-04-12',
  phone: '254712000001',
} as Patient

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/new', name: 'appointment-new', component: BookAppointmentView },
      { path: '/appointments/:id', name: 'appointment', component: { template: '<div />' } },
      { path: '/reception', name: 'reception', component: { template: '<div />' } },
      { path: '/patients/new', name: 'patient-new', component: { template: '<div />' } },
    ],
  })
  await router.push({ name: 'appointment-new', query: { patient: '01pat' } })
  const wrapper = mount(BookAppointmentView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

async function pickDepartmentAndSlot(wrapper: Awaited<ReturnType<typeof render>>['wrapper'], doctor = '') {
  await wrapper.find('#booking-department').setValue('general-opd')
  await flushPromises()
  if (doctor) {
    await wrapper.find('#booking-practitioner').setValue(doctor)
    await flushPromises()
  }
  await wrapper.find('.slot').trigger('click')
}

describe('BookAppointmentView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(patientsApi.getPatient).mockResolvedValue(demo)
    vi.mocked(appointmentsApi.createAppointment).mockReset()
  })

  it('preselects the patient from the opaque id and books "any doctor" by department', async () => {
    vi.mocked(appointmentsApi.createAppointment).mockResolvedValue({ id: '01appt' } as never)
    const { wrapper, router } = await render()
    expect(wrapper.find('.patient-banner').text()).toContain('GNH-000123')

    await pickDepartmentAndSlot(wrapper)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(appointmentsApi.createAppointment).toHaveBeenCalledWith({
      patient_id: '01pat',
      start_at: '2099-01-05T08:00:00+03:00',
      visit_type: 'new',
      department: 'general-opd',
    })
    expect(router.currentRoute.value.name).toBe('appointment')
  })

  it('books a chosen doctor by practitioner id', async () => {
    vi.mocked(appointmentsApi.createAppointment).mockResolvedValue({ id: '01appt' } as never)
    const { wrapper } = await render()
    await pickDepartmentAndSlot(wrapper, '01doc')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(vi.mocked(appointmentsApi.createAppointment).mock.calls[0]?.[0]).toMatchObject({ practitioner: '01doc' })
    expect(vi.mocked(appointmentsApi.createAppointment).mock.calls[0]?.[0]).not.toHaveProperty('department')
  })

  it('says when the slot was just taken and asks for another', async () => {
    vi.mocked(appointmentsApi.createAppointment).mockRejectedValue(new ApiError('conflict', 409))
    const { wrapper } = await render()
    await pickDepartmentAndSlot(wrapper)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.warning').text()).toContain('That slot was just taken')
    expect(wrapper.find('.slot.selected').exists()).toBe(false)
  })

  it('requires a department and slot before sending', async () => {
    const { wrapper } = await render()
    await wrapper.find('form').trigger('submit')
    expect(appointmentsApi.createAppointment).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Choose a department.')
  })
})
