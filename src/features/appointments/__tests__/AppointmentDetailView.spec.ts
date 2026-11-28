import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Appointment } from '@/api/appointments'
import AppointmentDetailView from '../AppointmentDetailView.vue'

vi.mock('@/api/appointments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/appointments')>()),
  getAppointment: vi.fn<typeof import('@/api/appointments').getAppointment>(),
  runAppointmentAction: vi.fn<typeof import('@/api/appointments').runAppointmentAction>(),
}))

const api = await import('@/api/appointments')

// Fictional data only.
const pendingAppt: Appointment = {
  id: '01appt',
  reference: 'APT-DEMO01',
  status: { value: 'pending', label: 'Awaiting approval' },
  start_at: '2026-11-30T09:00:00+03:00',
  end_at: '2026-11-30T09:30:00+03:00',
  visit_type: { value: 'follow_up', label: 'Follow-up' },
  reason: 'BP review',
  staff_notes: null,
  channel: 'public_web',
  queue_number: null,
  patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', phone: '254712000001', gender: 'female', age: 36 },
  fee: { amount: 0, currency: 'KES', payment_status: 'not_required', payment_due_at: null },
  reschedule_count: 0,
  cancellation_reason: null,
  rejection_reason: null,
  checked_in_at: null,
  started_at: null,
  completed_at: null,
  allowed_actions: ['approve', 'reject', 'reschedule', 'cancel'],
  timeline: [
    { event: 'booked', from: null, to: 'pending', actor: null, actor_type: 'patient', reason: null, meta: null, at: '2026-11-29T12:00:00+03:00' },
  ],
  created_at: null,
}

describe('AppointmentDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(api.getAppointment).mockResolvedValue(pendingAppt)
    vi.mocked(api.runAppointmentAction).mockReset()
  })

  async function render() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'reception', component: { template: '<div />' } },
        { path: '/p/:id', name: 'patient', component: { template: '<div />' } },
      ],
    })
    const wrapper = mount(AppointmentDetailView, { props: { id: '01appt' }, global: { plugins: [router] } })
    await flushPromises()
    return wrapper
  }

  it('offers exactly the supported allowed actions and notes the rest', async () => {
    const wrapper = await render()
    expect(wrapper.findAll('.actions button').map((b) => b.text())).toEqual(['Approve', 'Decline', 'Cancel appointment'])
    expect(wrapper.text()).toContain("Rescheduling and payments for this appointment aren't available")
    expect(wrapper.find('.patient-banner').text()).toContain('GNH-000123')
    expect(wrapper.text()).toContain('Booked')
  })

  it('requires a reason before declining', async () => {
    vi.mocked(api.runAppointmentAction).mockResolvedValue({ ...pendingAppt, status: { value: 'rejected', label: 'Declined' }, allowed_actions: [] })
    const wrapper = await render()
    await wrapper.findAll('.actions button').find((b) => b.text() === 'Decline')!.trigger('click')
    await wrapper.find('.confirm-panel').trigger('submit')
    expect(api.runAppointmentAction).not.toHaveBeenCalled()
    expect(wrapper.find('#action-reason-error').exists()).toBe(true)

    await wrapper.find('#action-reason').setValue('Doctor away that day')
    await wrapper.find('.confirm-panel').trigger('submit')
    await flushPromises()
    expect(api.runAppointmentAction).toHaveBeenCalledWith('01appt', 'reject', { reason: 'Doctor away that day', note: undefined })
    expect(wrapper.find('.notice').text()).toBe('Declined: Demo Patient.')
  })
})
