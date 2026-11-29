import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Appointment, Board } from '@/api/appointments'
import { useAuthStore } from '@/stores/auth'
import ReceptionBoardView from '../ReceptionBoardView.vue'

vi.mock('@/api/appointments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/appointments')>()),
  getBoard: vi.fn<typeof import('@/api/appointments').getBoard>(),
  listAppointments: vi.fn<typeof import('@/api/appointments').listAppointments>(async () => ({ data: [], pagination: null })),
  runAppointmentAction: vi.fn<typeof import('@/api/appointments').runAppointmentAction>(),
}))
vi.mock('@/api/departments', () => ({
  listDepartments: vi.fn<typeof import('@/api/departments').listDepartments>(async () => []),
}))

const api = await import('@/api/appointments')

// Fictional data only.
function appointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: '01appt',
    reference: 'APT-DEMO01',
    status: { value: 'approved', label: 'Confirmed' },
    start_at: '2026-11-30T09:00:00+03:00',
    end_at: '2026-11-30T09:30:00+03:00',
    visit_type: { value: 'new', label: 'New' },
    reason: null,
    channel: 'staff',
    queue_number: null,
    patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', phone: '254712000001', gender: 'female', age: 36 },
    fee: { amount: 0, currency: 'KES', payment_status: 'not_required', payment_due_at: null },
    reschedule_count: 0,
    cancellation_reason: null,
    rejection_reason: null,
    checked_in_at: null,
    started_at: null,
    completed_at: null,
    allowed_actions: ['check_in', 'cancel', 'reschedule'],
    created_at: null,
    ...overrides,
  }
}

function board(appt: Appointment): Board {
  return {
    date: '2026-11-30',
    totals: { approved: 1 },
    practitioners: [
      { practitioner: { id: '01doc', name: 'Dr. Demo' }, counts: {}, now_serving: null, queue: [], appointments: [appt] },
    ],
  }
}

function router() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'reception', component: ReceptionBoardView },
      { path: '/appointments/:id', name: 'appointment', component: { template: '<div />' } },
    ],
  })
}

describe('ReceptionBoardView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().permissions = ['appointments.view', 'appointments.check_in']
    vi.mocked(api.getBoard).mockReset()
    vi.mocked(api.runAppointmentAction).mockReset()
  })

  it('shows one-click steps from allowed_actions and links to the rest', async () => {
    vi.mocked(api.getBoard).mockResolvedValue(board(appointment()))
    const wrapper = mount(ReceptionBoardView, { global: { plugins: [router()] } })
    await flushPromises()

    expect(wrapper.text()).toContain('Dr. Demo')
    expect(wrapper.text()).toContain('Demo Patient')
    const buttons = wrapper.findAll('.appt-actions button').map((b) => b.text())
    expect(buttons).toEqual(['Check in'])
    expect(wrapper.find('.appt-actions a').text()).toBe('More actions')
  })

  it('checks in, shows the queue number and reloads the board', async () => {
    vi.mocked(api.getBoard).mockResolvedValue(board(appointment()))
    vi.mocked(api.runAppointmentAction).mockResolvedValue(
      appointment({ status: { value: 'checked_in', label: 'Checked in' }, queue_number: 3, allowed_actions: [] }),
    )
    const wrapper = mount(ReceptionBoardView, { global: { plugins: [router()] } })
    await flushPromises()
    await wrapper.find('.appt-actions button').trigger('click')
    await flushPromises()

    expect(api.runAppointmentAction).toHaveBeenCalledWith('01appt', 'check_in')
    expect(wrapper.find('.notice').text()).toBe('Checked in: Demo Patient. Queue number 3.')
    expect(api.getBoard).toHaveBeenCalledTimes(2)
  })

  it('offers to link a pass card straight after check-in', async () => {
    useAuthStore().permissions = ['appointments.view', 'appointments.check_in', 'tags.assign']
    vi.mocked(api.getBoard).mockResolvedValue(board(appointment()))
    vi.mocked(api.runAppointmentAction).mockResolvedValue(
      appointment({ status: { value: 'checked_in', label: 'Checked in' }, queue_number: 3, allowed_actions: [] }),
    )
    const wrapper = mount(ReceptionBoardView, { global: { plugins: [router()], stubs: { teleport: true } } })
    await flushPromises()
    expect(wrapper.find('.link-dialog').exists()).toBe(false)
    await wrapper.find('.appt-actions button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.link-dialog').exists()).toBe(true)
    expect(wrapper.find('.link-dialog #link-value').exists()).toBe(true)
    await wrapper.find('.link-dialog .link-close').trigger('click')
    expect(wrapper.find('.link-dialog').exists()).toBe(false)
  })
})
