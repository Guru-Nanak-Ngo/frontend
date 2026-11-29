import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Appointment } from '@/api/appointments'
import type { Bill } from '@/api/billing'
import { unsupportedActions } from '@/domain/appointments'
import AppointmentFeePanel from '../AppointmentFeePanel.vue'
import BillListView from '../BillListView.vue'
import ReceiptSlip from '../ReceiptSlip.vue'

vi.mock('@/api/billing', () => ({
  listBills: vi.fn<typeof import('@/api/billing').listBills>(),
  payAppointmentMpesa: vi.fn<typeof import('@/api/billing').payAppointmentMpesa>(),
  payAppointmentCash: vi.fn<typeof import('@/api/billing').payAppointmentCash>(),
  waiveAppointmentFee: vi.fn<typeof import('@/api/billing').waiveAppointmentFee>(),
}))
vi.mock('@/api/appointments', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/appointments')>()),
  getAppointment: vi.fn<typeof import('@/api/appointments').getAppointment>(),
}))

const billingApi = vi.mocked(await import('@/api/billing'))
const appointmentsApi = vi.mocked(await import('@/api/appointments'))

// Fictional data only.
function bill(overrides: Partial<Bill> = {}): Bill {
  return {
    id: '01bill', bill_no: 'BILL-000042', status: 'settled', currency: 'KES', total: 245, paid: 225, waived: 20, balance: 0,
    patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', phone: '254712000001' },
    visit: { id: '01visit', visit_no: 'V-000042', status: 'active' },
    items: [
      { id: 'l1', category: 'pharmacy', description: 'Amoxicillin 500mg capsule', quantity: 15, unit_price: 15, amount: 225, paid: true },
      { id: 'l2', category: 'pharmacy', description: 'Paracetamol 500mg tablet', quantity: 10, unit_price: 2, amount: 20, paid: true },
    ],
    payments: [
      { id: 'p1', method: 'mpesa', status: 'success', amount: 225, mpesa_receipt: 'TKR1ABC2DE', reference: null, result_desc: null, paid_at: '2099-01-05T11:00:00+03:00', created_at: '2099-01-05T10:59:00+03:00' },
      { id: 'p0', method: 'mpesa', status: 'cancelled', amount: 225, mpesa_receipt: null, reference: null, result_desc: 'Request cancelled by user', paid_at: null, created_at: '2099-01-05T10:55:00+03:00' },
    ],
    settled_at: '2099-01-05T11:00:00+03:00',
    allowed_actions: [],
    ...overrides,
  }
}

function appointment(overrides: Partial<Appointment> = {}): Appointment {
  return {
    id: '01appt', reference: 'APT-TEST01', status: { value: 'approved', label: 'Approved' },
    start_at: '2099-01-05T09:00:00+03:00', end_at: '2099-01-05T09:30:00+03:00',
    visit_type: { value: 'new', label: 'New' }, reason: null, channel: 'staff', queue_number: null,
    patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', phone: '254712000001', gender: 'female', age: 36 },
    fee: { amount: 1500, currency: 'KES', payment_status: 'unpaid', payment_due_at: null },
    reschedule_count: 0, cancellation_reason: null, rejection_reason: null, checked_in_at: null, started_at: null, completed_at: null,
    allowed_actions: ['collect_payment', 'waive_fee', 'check_in'],
    created_at: null,
    ...overrides,
  }
}

const button = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
})

describe('BillListView', () => {
  it('shows unpaid bills by default with balance and search', async () => {
    billingApi.listBills.mockResolvedValue({ data: [bill({ status: 'open', balance: 245, paid: 0, waived: 0 })], pagination: null })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/billing', name: 'bills', component: BillListView },
        { path: '/billing/:id', name: 'bill', component: { template: '<div />' } },
      ],
    })
    await router.push('/billing')
    const wrapper = mount(BillListView, { global: { plugins: [router] } })
    await flushPromises()
    expect(billingApi.listBills).toHaveBeenCalledWith(expect.objectContaining({ status: 'open' }))
    expect(wrapper.text()).toContain('BILL-000042')
    expect(wrapper.text()).toContain('Unpaid')
    expect(wrapper.find('a').attributes('href')).toBe('/billing/01bill')
  })
})

describe('ReceiptSlip', () => {
  it('lists lines, totals and only successful payments, and prints', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    const wrapper = mount(ReceiptSlip, { props: { bill: bill() } })
    const text = wrapper.text()
    expect(text).toContain('Receipt')
    expect(text).toContain('BILL-000042')
    expect(text).toContain('Amoxicillin 500mg capsule × 15')
    expect(text).toContain('TKR1ABC2DE')
    expect(text).not.toContain('Request cancelled by user')
    await button(wrapper, 'Print receipt')!.trigger('click')
    expect(print).toHaveBeenCalledOnce()
  })

  it('says statement, not receipt, while there is a balance', () => {
    const wrapper = mount(ReceiptSlip, { props: { bill: bill({ status: 'open', balance: 20 }) } })
    expect(wrapper.text()).toContain('Statement')
  })
})

describe('AppointmentFeePanel', () => {
  it('treats payment actions as supported on the appointment page', () => {
    expect(unsupportedActions(['collect_payment', 'waive_fee', 'check_in'])).toEqual([])
  })

  it('records cash and passes the updated appointment up', async () => {
    const paid = appointment({ fee: { amount: 1500, currency: 'KES', payment_status: 'paid', payment_due_at: null }, allowed_actions: ['check_in'] })
    billingApi.payAppointmentCash.mockResolvedValue({ payment: {} as never, appointment: paid })
    const wrapper = mount(AppointmentFeePanel, { props: { appointment: appointment() } })
    await button(wrapper, 'Cash')!.trigger('click')
    await wrapper.find('#fee-ref').setValue('RB-0042')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(billingApi.payAppointmentCash).toHaveBeenCalledWith('01appt', 'RB-0042')
    expect(wrapper.emitted('updated')![0]).toEqual([paid])
  })

  it('polls while an M-Pesa prompt is waiting', async () => {
    vi.useFakeTimers()
    appointmentsApi.getAppointment.mockResolvedValue(appointment({ fee: { amount: 1500, currency: 'KES', payment_status: 'paid', payment_due_at: null } }))
    const wrapper = mount(AppointmentFeePanel, {
      props: { appointment: appointment({ fee: { amount: 1500, currency: 'KES', payment_status: 'pending', payment_due_at: null } }) },
    })
    expect(wrapper.text()).toContain('Waiting for the patient to enter their M-Pesa PIN')
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(appointmentsApi.getAppointment).toHaveBeenCalledWith('01appt')
    expect(wrapper.emitted('updated')).toHaveLength(1)
    vi.useRealTimers()
  })

  it('needs a reason to waive and hides buttons the API does not allow', async () => {
    const wrapper = mount(AppointmentFeePanel, { props: { appointment: appointment({ allowed_actions: ['waive_fee'] }) } })
    expect(button(wrapper, 'M-Pesa')).toBeUndefined()
    await button(wrapper, 'Waive')!.trigger('click')
    await wrapper.find('form').trigger('submit')
    expect(billingApi.waiveAppointmentFee).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Give a reason.')
  })
})
