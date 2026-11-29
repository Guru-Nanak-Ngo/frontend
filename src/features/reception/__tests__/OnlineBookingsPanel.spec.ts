import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Appointment } from '@/api/appointments'
import OnlineBookingsPanel from '../OnlineBookingsPanel.vue'

vi.mock('@/api/appointments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/appointments')>()),
  listAppointments: vi.fn<typeof import('@/api/appointments').listAppointments>(),
  runAppointmentAction: vi.fn<typeof import('@/api/appointments').runAppointmentAction>(),
}))
vi.mock('@/i18n/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/i18n/format')>()),
  hospitalToday: () => '2099-01-05',
}))

const api = vi.mocked(await import('@/api/appointments'))

// Fictional data only.
function booking(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: '01appt', reference: 'APT-TEST01', status: { value: 'pending', label: 'Awaiting approval' },
    start_at: '2099-01-06T09:00:00+03:00', end_at: '2099-01-06T09:30:00+03:00',
    visit_type: { value: 'new', label: 'New consultation' }, reason: 'Toothache', channel: 'public_web', queue_number: null,
    patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', phone: '254712000001', gender: 'female', age: 36, registration_status: 'provisional' },
    department: { slug: 'dental', name: 'Dental Clinic' },
    fee: { amount: 0, currency: 'KES', payment_status: 'not_required', payment_due_at: null },
    reschedule_count: 0, cancellation_reason: null, rejection_reason: null, checked_in_at: null, started_at: null, completed_at: null,
    allowed_actions: ['approve', 'reject', 'cancel', 'register'],
    created_at: null,
    ...overrides,
  }
}

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/reception', name: 'reception', component: { template: '<div />' } },
      { path: '/appointments/:id', name: 'appointment', component: { template: '<div />' } },
      { path: '/registration/:id', name: 'patient-register', component: { template: '<div />' } },
    ],
  })
  await router.push('/reception')
  const wrapper = mount(OnlineBookingsPanel, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const button = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('OnlineBookingsPanel', () => {
  it('lists requests waiting for approval and approved patients still to register', async () => {
    api.listAppointments.mockImplementation(async (params) =>
      params?.status === 'pending'
        ? { data: [booking()], pagination: null }
        : {
            data: [
              booking({ id: '02appt', reference: 'APT-TEST02', status: { value: 'approved', label: 'Approved' }, allowed_actions: ['register', 'cancel'] }),
              // Staff bookings and registered patients are not reception's to-do here.
              booking({ id: '03appt', channel: 'staff', status: { value: 'approved', label: 'Approved' }, allowed_actions: [] }),
              booking({ id: '04appt', status: { value: 'approved', label: 'Approved' }, allowed_actions: ['check_in'], patient: { ...booking().patient!, registration_status: 'registered' } }),
            ],
            pagination: null,
          },
    )
    const wrapper = await render()
    expect(api.listAppointments).toHaveBeenCalledWith({ status: 'pending', from: '2099-01-05', per_page: 100 })
    expect(api.listAppointments).toHaveBeenCalledWith({ status: 'approved', from: '2099-01-05', per_page: 100 })
    expect(wrapper.text()).toContain('Waiting for approval (1)')
    expect(wrapper.text()).toContain('Approved, patient still to register (1)')
    expect(wrapper.text()).toContain('APT-TEST02')
    expect(wrapper.text()).toContain('Website')
    expect(wrapper.text()).toContain('New patient: register')
    expect(wrapper.find('.count').text()).toBe('2')
    const register = wrapper.findAll('a').find((a) => a.text() === 'Register patient')
    expect(register?.attributes('href')).toBe('/registration/01pat?appointment=01appt')
  })

  it('approves in one click and tells the board to refresh', async () => {
    api.listAppointments.mockImplementation(async (params) => ({ data: params?.status === 'pending' ? [booking()] : [], pagination: null }))
    api.runAppointmentAction.mockResolvedValue(booking({ status: { value: 'approved', label: 'Approved' } }))
    const wrapper = await render()
    await button(wrapper, 'Approve')!.trigger('click')
    await flushPromises()
    expect(api.runAppointmentAction).toHaveBeenCalledWith('01appt', 'approve')
    expect(wrapper.text()).toContain('Approved APT-TEST01 for Demo Patient.')
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it('needs a reason to decline', async () => {
    api.listAppointments.mockImplementation(async (params) => ({ data: params?.status === 'pending' ? [booking()] : [], pagination: null }))
    api.runAppointmentAction.mockResolvedValue(booking({ status: { value: 'rejected', label: 'Declined' } }))
    const wrapper = await render()
    await button(wrapper, 'Decline')!.trigger('click')
    await wrapper.find('form.decline').trigger('submit')
    expect(api.runAppointmentAction).not.toHaveBeenCalled()
    await wrapper.find('form.decline input').setValue('Doctor away that day, please choose another date')
    await wrapper.find('form.decline').trigger('submit')
    await flushPromises()
    expect(api.runAppointmentAction).toHaveBeenCalledWith('01appt', 'reject', { reason: 'Doctor away that day, please choose another date' })
  })

  it('says when nothing is waiting', async () => {
    api.listAppointments.mockResolvedValue({ data: [], pagination: null })
    const wrapper = await render()
    expect(wrapper.text()).toContain('No booking requests are waiting.')
    expect(wrapper.text()).toContain('Every upcoming online patient is registered.')
  })
})
