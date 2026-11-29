import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { usePublicBookingStore } from '@/stores/publicBooking'
import PaymentPanel from '../PaymentPanel.vue'
import { appointment, session } from './fixtures'

vi.mock('@/api/publicBooking', () => ({
  getPaymentStatus: vi.fn<typeof import('@/api/publicBooking').getPaymentStatus>(),
  payBooking: vi.fn<typeof import('@/api/publicBooking').payBooking>(),
}))

const api = vi.mocked(await import('@/api/publicBooking'))

const NOW = new Date('2099-01-01T12:00:00+03:00')
const pendingPayment = {
  status: { value: 'pending_payment' as const, label: 'Awaiting payment' },
  fee: { amount: 1500, currency: 'KES', payment_status: 'pending', payment_due_at: '2099-01-01T12:15:00+03:00' },
}
const attempt = (status: string, extra: Record<string, unknown> = {}) => ({
  method: 'mpesa',
  status,
  message: null,
  receipt: null,
  phone: '2547•••••001',
  requested_at: '2099-01-01T12:00:05+03:00',
  ...extra,
})

function render() {
  usePublicBookingStore().setSession(session(pendingPayment))
  return mount(PaymentPanel)
}

describe('PaymentPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('asks the patient to enter their PIN, with a countdown', () => {
    const wrapper = render()
    expect(wrapper.text()).toMatch(/enter your M-Pesa PIN to pay .*1,500/)
    expect(wrapper.text()).toContain('Time left to pay: 15:00')
  })

  it('polls until paid, then stops and shows the receipt', async () => {
    api.getPaymentStatus
      .mockResolvedValueOnce({ appointment: appointment(pendingPayment), payment: attempt('pending') })
      .mockResolvedValueOnce({
        appointment: appointment({ fee: { ...pendingPayment.fee, payment_status: 'paid', payment_due_at: null } }),
        payment: attempt('success', { receipt: 'TKR1ABC2DE' }),
      })
    const wrapper = render()
    await vi.advanceTimersByTimeAsync(4000)
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(api.getPaymentStatus).toHaveBeenCalledTimes(2)
    expect(api.getPaymentStatus).toHaveBeenCalledWith('APT-TEST01', 'tok-test')
    expect(wrapper.text()).toContain('Payment received. M-Pesa receipt TKR1ABC2DE.')
    await vi.advanceTimersByTimeAsync(20000)
    expect(api.getPaymentStatus).toHaveBeenCalledTimes(2)
  })

  it('offers to try again after a failed prompt, optionally from another number', async () => {
    api.getPaymentStatus.mockResolvedValue({
      appointment: appointment(pendingPayment),
      payment: attempt('cancelled', { message: 'Request cancelled by user' }),
    })
    api.payBooking.mockResolvedValue({ appointment: appointment(pendingPayment), payment: attempt('pending') })
    const wrapper = render()
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(wrapper.text()).toContain('The payment was not completed.')
    expect(wrapper.text()).toContain('Request cancelled by user')

    await wrapper.find('#pb-pay-phone').setValue('0799888777')
    await wrapper.find('form.retry').trigger('submit')
    await flushPromises()
    expect(api.payBooking).toHaveBeenCalledWith('APT-TEST01', 'tok-test', '0799888777')
    expect(wrapper.text()).toContain('A new M-Pesa prompt has been sent.')
  })

  it('rejects a non-Kenyan number for the retry', async () => {
    const wrapper = render()
    await wrapper.find('#pb-pay-phone').setValue('123')
    await wrapper.find('form.retry').trigger('submit')
    expect(api.payBooking).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Enter a Kenyan mobile number')
  })

  it('offers to book again when the reservation expired', async () => {
    api.getPaymentStatus.mockResolvedValue({
      appointment: appointment({ ...pendingPayment, status: { value: 'expired', label: 'Expired' } }),
      payment: attempt('timeout'),
    })
    const wrapper = render()
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(wrapper.text()).toContain('The time to pay has run out')
    await wrapper.findAll('button').find((b) => b.text() === 'Book again')!.trigger('click')
    expect(wrapper.emitted('book-again')).toHaveLength(1)
  })

  it('stops polling when it leaves the page', async () => {
    api.getPaymentStatus.mockResolvedValue({ appointment: appointment(pendingPayment), payment: attempt('pending') })
    const wrapper = render()
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(20000)
    expect(api.getPaymentStatus).not.toHaveBeenCalled()
  })
})
