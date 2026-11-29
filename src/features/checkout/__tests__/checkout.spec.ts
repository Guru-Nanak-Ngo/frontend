import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/client'
import type { CheckoutPreview, VisitDetail } from '@/api/visits'
import { useAuthStore } from '@/stores/auth'
import CheckoutView from '../CheckoutView.vue'

vi.mock('@/api/visits', () => ({
  previewCheckoutScan: vi.fn<typeof import('@/api/visits').previewCheckoutScan>(),
  confirmCheckoutScan: vi.fn<typeof import('@/api/visits').confirmCheckoutScan>(),
  listVisits: vi.fn<typeof import('@/api/visits').listVisits>(),
  checkoutVisit: vi.fn<typeof import('@/api/visits').checkoutVisit>(),
}))
vi.mock('@/api/billing', () => ({
  getBill: vi.fn<typeof import('@/api/billing').getBill>(),
  getVisitBill: vi.fn<typeof import('@/api/billing').getVisitBill>(),
  payBillMpesa: vi.fn<typeof import('@/api/billing').payBillMpesa>(),
  payBillCash: vi.fn<typeof import('@/api/billing').payBillCash>(),
  waiveBill: vi.fn<typeof import('@/api/billing').waiveBill>(),
}))

const visitsApi = vi.mocked(await import('@/api/visits'))
const billingApi = vi.mocked(await import('@/api/billing'))

// Fictional data only.
const patient = { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', gender: 'female', age: 36, phone: '254712000001' }
const visit: VisitDetail = {
  id: '01visit', visit_no: 'V-000042', type: 'outpatient', status: 'active', location: null, department: null, practitioner: null,
  opened_at: '2099-01-05T08:50:00+03:00', closed_at: null, active_tags: [{ id: 't1', code: 'GNH-TAG-000016', has_rfid: true }], allowed_actions: ['checkout'],
  patient,
}

function preview(overrides: Partial<CheckoutPreview> = {}): CheckoutPreview {
  return {
    patient,
    visit,
    cards: [{ code: 'GNH-TAG-000016', status: 'assigned', has_rfid: true }],
    can_checkout: true,
    blockers: [],
    warnings: [],
    checklist: { bill: null, open_prescriptions: [], open_lab_orders: [], consultation_completed: true },
    ...overrides,
  }
}

const button = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

async function scan(wrapper: VueWrapper) {
  const input = wrapper.find('#checkout-scan-value')
  await input.setValue('GNH-TAG-000016')
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  useAuthStore().permissions = ['visits.checkout', 'visits.view', 'tags.scan', 'billing.view', 'payments.collect']
})

describe('CheckoutView', () => {
  it('previews, needs identity confirmed, checks out and prompts to collect the card', async () => {
    visitsApi.previewCheckoutScan.mockResolvedValue(preview({ warnings: [{ code: 'open_prescription', message: 'Prescription RX-000123 not yet collected from the pharmacy.' }] }))
    visitsApi.confirmCheckoutScan.mockResolvedValue({
      checked_out: true, visit: { ...visit, status: 'checked_out' }, released_cards: [{ code: 'GNH-TAG-000016', status: 'available', has_rfid: true }], warnings: [],
    })
    const wrapper = mount(CheckoutView)
    await scan(wrapper)
    expect(visitsApi.previewCheckoutScan).toHaveBeenCalledWith('GNH-TAG-000016')
    expect(wrapper.text()).toContain('Prescription RX-000123 not yet collected')
    expect(button(wrapper, 'Check out')).toBeUndefined() // identity first
    await button(wrapper, 'Yes, name and date of birth match')!.trigger('click')
    await wrapper.find('form.finish').trigger('submit')
    await flushPromises()
    expect(visitsApi.confirmCheckoutScan).toHaveBeenCalledWith('GNH-TAG-000016', undefined)
    expect(wrapper.text()).toContain('Collect card GNH-TAG-000016 and return it to the card box.')
  })

  it('shows an unpaid bill as a blocker and previews again once it is paid', async () => {
    visitsApi.previewCheckoutScan
      .mockResolvedValueOnce(preview({
        can_checkout: false,
        blockers: [{ code: 'unpaid_bill', message: 'This visit has an unpaid bill of KES 1,250. Collect payment or waive it before checkout.', bill_id: '01bill', amount: 1250 }],
      }))
      .mockResolvedValueOnce(preview())
    billingApi.getBill.mockResolvedValue({
      id: '01bill', bill_no: 'BILL-000042', status: 'open', currency: 'KES', total: 1250, paid: 0, waived: 0, balance: 1250,
      items: [], payments: [], settled_at: null, allowed_actions: ['pay_cash'],
    })
    billingApi.payBillCash.mockResolvedValue({
      payment: {} as never,
      bill: { id: '01bill', bill_no: 'BILL-000042', status: 'settled', currency: 'KES', total: 1250, paid: 1250, waived: 0, balance: 0, items: [], payments: [], settled_at: null, allowed_actions: [] },
    })
    const wrapper = mount(CheckoutView)
    await scan(wrapper)
    expect(wrapper.find('.blocker').text()).toContain('unpaid bill of KES 1,250')
    expect(wrapper.text()).not.toContain('Yes, name and date of birth match')
    await button(wrapper, 'Take payment')!.trigger('click')
    await flushPromises()
    await button(wrapper, 'Cash')!.trigger('click')
    await wrapper.find('.bill-panel form').trigger('submit')
    await flushPromises()
    expect(visitsApi.previewCheckoutScan).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Nothing is outstanding.')
  })

  it('explains a lost or blank card and offers the visit search', async () => {
    visitsApi.previewCheckoutScan.mockRejectedValue(new ApiError('validation', 422))
    const wrapper = mount(CheckoutView)
    await scan(wrapper)
    expect(wrapper.text()).toContain("This card can't be used for checkout")
  })

  it('checks out by visit when there is no card, loading the bill on an unpaid refusal', async () => {
    visitsApi.listVisits.mockResolvedValue({ data: [visit], pagination: null })
    visitsApi.checkoutVisit.mockRejectedValue(new ApiError('validation', 422))
    billingApi.getVisitBill.mockResolvedValue({
      id: '01bill', bill_no: 'BILL-000042', status: 'open', currency: 'KES', total: 1250, paid: 0, waived: 0, balance: 1250,
      items: [], payments: [], settled_at: null, allowed_actions: ['pay_cash'],
    })
    billingApi.getBill.mockResolvedValue({
      id: '01bill', bill_no: 'BILL-000042', status: 'open', currency: 'KES', total: 1250, paid: 0, waived: 0, balance: 1250,
      items: [], payments: [], settled_at: null, allowed_actions: ['pay_cash'],
    })
    const wrapper = mount(CheckoutView)
    await button(wrapper, 'No card? Find the visit instead')!.trigger('click')
    await wrapper.find('#checkout-search').setValue('Demo')
    await wrapper.find('form.search').trigger('submit')
    await flushPromises()
    expect(visitsApi.listVisits).toHaveBeenCalledWith({ status: 'active', q: 'Demo', per_page: 20 })
    await wrapper.find('.result').trigger('click')
    await button(wrapper, 'Yes, name and date of birth match')!.trigger('click')
    await wrapper.find('form.finish').trigger('submit')
    await flushPromises()
    expect(visitsApi.checkoutVisit).toHaveBeenCalledWith('01visit', undefined)
    expect(wrapper.text()).toMatch(/unpaid bill of .*1,250/)
    expect(wrapper.text()).toContain('Bill BILL-000042')
  })

  it('refuses staff without checkout permission', () => {
    useAuthStore().permissions = ['visits.view']
    const wrapper = mount(CheckoutView)
    expect(wrapper.text()).toContain("Your account can't check patients out.")
    expect(wrapper.find('#checkout-scan-value').exists()).toBe(false)
  })
})
