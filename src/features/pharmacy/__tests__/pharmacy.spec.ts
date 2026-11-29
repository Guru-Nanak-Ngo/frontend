import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { Bill } from '@/api/billing'
import type { Prescription } from '@/api/pharmacy'
import type { ScanResult } from '@/api/tags'
import BillPanel from '@/features/billing/BillPanel.vue'
import { useAuthStore } from '@/stores/auth'
import PharmacyCardCheck from '../PharmacyCardCheck.vue'
import PharmacyQueueView from '../PharmacyQueueView.vue'
import PrescriptionView from '../PrescriptionView.vue'

vi.mock('@/api/pharmacy', () => ({
  listPrescriptions: vi.fn<typeof import('@/api/pharmacy').listPrescriptions>(),
  getPrescription: vi.fn<typeof import('@/api/pharmacy').getPrescription>(),
  chargePrescription: vi.fn<typeof import('@/api/pharmacy').chargePrescription>(),
  dispensePrescription: vi.fn<typeof import('@/api/pharmacy').dispensePrescription>(),
  cancelPrescription: vi.fn<typeof import('@/api/pharmacy').cancelPrescription>(),
  listDrugs: vi.fn<typeof import('@/api/pharmacy').listDrugs>(async () => ({ data: [], pagination: null })),
}))
vi.mock('@/api/billing', () => ({
  getBill: vi.fn<typeof import('@/api/billing').getBill>(),
  getVisitBill: vi.fn<typeof import('@/api/billing').getVisitBill>(),
  payBillMpesa: vi.fn<typeof import('@/api/billing').payBillMpesa>(),
  payBillCash: vi.fn<typeof import('@/api/billing').payBillCash>(),
  waiveBill: vi.fn<typeof import('@/api/billing').waiveBill>(),
}))
vi.mock('@/api/tags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/tags')>()),
  scanTag: vi.fn<typeof import('@/api/tags').scanTag>(),
}))

const pharmacyApi = vi.mocked(await import('@/api/pharmacy'))
const billingApi = vi.mocked(await import('@/api/billing'))
const tagsApi = vi.mocked(await import('@/api/tags'))

// Fictional data only.
const patient = { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', gender: 'female', age: 36, phone: '254712000001' }

function prescription(overrides: Partial<Prescription> = {}): Prescription {
  return {
    id: '01rx',
    prescription_no: 'RX-000123',
    status: 'pending',
    notes: 'Acute tonsillitis',
    patient,
    visit: { id: '01visit', visit_no: 'V-000042' },
    prescribed_by: 'Dr. Demo',
    prescribed_at: '2099-01-05T10:40:00+03:00',
    charged_at: null,
    dispensed_at: null,
    items: [
      {
        id: '01item', drug_name: 'Amoxicillin 500mg capsule', drug: null, in_catalogue: true, dose: '500mg', dose_units: 1,
        route: 'oral', frequency: 'tds', duration_days: 5, quantity: 15, instructions: null, status: 'pending', substitute: null,
        charged_quantity: null, unit_price: 15, quantity_dispensed: null, pharmacist_note: null,
      },
    ],
    billing: { enabled: false, payment_timing: 'before_dispense', amount_due: 0 },
    dispense_blocked_reason: null,
    allowed_actions: ['dispense'],
    ...overrides,
  }
}

function scan(overrides: Partial<ScanResult> = {}): ScanResult {
  return {
    tag: { id: '01tag', code: 'GNH-TAG-000001', status: 'assigned', has_rfid: false },
    patient: { ...patient, date_of_birth: '1990-04-12' },
    visit: null,
    appointments_today: [],
    alerts: [],
    ...overrides,
  }
}

function bill(overrides: Partial<Bill> = {}): Bill {
  return {
    id: '01bill', bill_no: 'BILL-000042', status: 'open', currency: 'KES', total: 225, paid: 0, waived: 0, balance: 225,
    patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', phone: '254712000001' },
    visit: { id: '01visit', visit_no: 'V-000042', status: 'active' },
    items: [{ id: '01line', category: 'pharmacy', description: 'Amoxicillin 500mg capsule', quantity: 15, unit_price: 15, amount: 225, paid: false }],
    payments: [],
    settled_at: null,
    allowed_actions: ['pay_mpesa', 'pay_cash', 'waive'],
    ...overrides,
  }
}

async function mountAt(component: unknown, path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/pharmacy', name: 'pharmacy-queue', component: { template: '<div />' } },
      { path: '/pharmacy/prescriptions/:id', name: 'prescription', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  const wrapper = mount(component as never, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

const button = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

async function scanAndConfirm(wrapper: VueWrapper) {
  const input = wrapper.find('input[id$="-value"]')
  await input.setValue('GNH-TAG-000001')
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  useAuthStore().permissions = ['prescriptions.view', 'prescriptions.dispense', 'tags.scan', 'billing.view', 'payments.collect']
})

describe('PharmacyQueueView', () => {
  it('lists open prescriptions with the amount due and why dispensing is blocked', async () => {
    pharmacyApi.listPrescriptions.mockResolvedValue({
      data: [prescription({
        status: 'awaiting_payment',
        billing: { enabled: true, payment_timing: 'before_dispense', amount_due: 225 },
        dispense_blocked_reason: 'Payment of KES 225 is required before dispensing.',
      })],
      pagination: null,
    })
    const { wrapper } = await mountAt(PharmacyQueueView, '/pharmacy')
    expect(pharmacyApi.listPrescriptions).toHaveBeenCalledWith(expect.objectContaining({ status: '' }))
    expect(wrapper.text()).toContain('RX-000123')
    expect(wrapper.text()).toContain('Awaiting payment')
    expect(wrapper.text()).toContain('Payment of KES 225 is required before dispensing.')
    expect(wrapper.text()).toMatch(/225/)
  })
})

describe('PharmacyCardCheck', () => {
  it('stops when the card belongs to someone else', async () => {
    tagsApi.scanTag.mockResolvedValue(scan({ patient: { ...patient, id: '02other', full_name: 'Other Person', date_of_birth: null } }))
    const wrapper = mount(PharmacyCardCheck, { props: { expectedPatientId: '01pat' } })
    await scanAndConfirm(wrapper)
    expect(tagsApi.scanTag).toHaveBeenCalledWith('GNH-TAG-000001', 'pharmacy')
    expect(wrapper.text()).toContain("Stop: don't hand over drugs")
    expect(wrapper.text()).toContain('different patient')
    expect(wrapper.emitted('confirmed')).toBeUndefined()
  })

  it('needs the pharmacist to confirm name and DOB even on a match', async () => {
    tagsApi.scanTag.mockResolvedValue(scan())
    const wrapper = mount(PharmacyCardCheck, { props: { expectedPatientId: '01pat' } })
    await scanAndConfirm(wrapper)
    expect(wrapper.emitted('confirmed')).toBeUndefined()
    await wrapper.find('.confirm-buttons button').trigger('click')
    expect(wrapper.emitted('confirmed')).toHaveLength(1)
  })
})

describe('PrescriptionView', () => {
  it('only dispenses after the patient is confirmed, sending only changed items', async () => {
    pharmacyApi.getPrescription.mockResolvedValue(prescription())
    pharmacyApi.dispensePrescription.mockResolvedValue(prescription({ status: 'dispensed', allowed_actions: [] }))
    const { wrapper } = await mountAt(PrescriptionView, '/pharmacy/prescriptions/01rx')
    expect(button(wrapper, 'Dispense')!.attributes('disabled')).toBeDefined()

    await wrapper.find('.checkbox input').setValue(true) // no card
    await button(wrapper, 'Yes, name and date of birth match')!.trigger('click')
    await button(wrapper, 'Dispense')!.trigger('click')
    await flushPromises()
    expect(pharmacyApi.dispensePrescription).toHaveBeenCalledWith('01rx', [])
    expect(wrapper.text()).toContain('Dispensed.')
  })

  it('requires a note when an item is not given (quantity 0)', async () => {
    pharmacyApi.getPrescription.mockResolvedValue(prescription())
    pharmacyApi.dispensePrescription.mockResolvedValue(prescription({ status: 'partially_dispensed', allowed_actions: [] }))
    const { wrapper } = await mountAt(PrescriptionView, '/pharmacy/prescriptions/01rx')
    await wrapper.find('.checkbox input').setValue(true)
    await button(wrapper, 'Yes, name and date of birth match')!.trigger('click')
    await wrapper.find('#plan-qty-01item').setValue('0')
    await button(wrapper, 'Dispense')!.trigger('click')
    expect(pharmacyApi.dispensePrescription).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Add a note explaining the change.')

    await wrapper.find('#plan-note-01item').setValue('Patient has some at home')
    await button(wrapper, 'Dispense')!.trigger('click')
    await flushPromises()
    expect(pharmacyApi.dispensePrescription).toHaveBeenCalledWith('01rx', [{ id: '01item', quantity: 0, note: 'Patient has some at home' }])
  })

  it('charges, then shows the bill to collect payment', async () => {
    pharmacyApi.getPrescription.mockResolvedValue(prescription({ billing: { enabled: true, payment_timing: 'before_dispense', amount_due: 0 }, allowed_actions: ['charge'] }))
    pharmacyApi.chargePrescription.mockResolvedValue({
      prescription: prescription({ status: 'awaiting_payment', charged_at: '2099-01-05T10:50:00+03:00', allowed_actions: ['collect_payment'], billing: { enabled: true, payment_timing: 'before_dispense', amount_due: 225 } }),
      bill_id: '01bill',
    })
    billingApi.getBill.mockResolvedValue(bill())
    const { wrapper } = await mountAt(PrescriptionView, '/pharmacy/prescriptions/01rx')
    await wrapper.find('.checkbox input').setValue(true)
    await button(wrapper, 'Yes, name and date of birth match')!.trigger('click')
    await button(wrapper, 'Charge to the bill')!.trigger('click')
    await flushPromises()
    expect(pharmacyApi.chargePrescription).toHaveBeenCalledWith('01rx', [])
    expect(billingApi.getBill).toHaveBeenCalledWith('01bill')
    expect(wrapper.text()).toContain('Bill BILL-000042')
    expect(wrapper.text()).toContain('The charged quantities are what will be handed over.')
  })

  it('maps a stock error to the item', async () => {
    pharmacyApi.getPrescription.mockResolvedValue(prescription())
    pharmacyApi.dispensePrescription.mockRejectedValue(
      new ApiError('validation', 422, null, { 'items.0.quantity': ['Only 3 capsules of Amoxicillin in stock.'] }),
    )
    const { wrapper } = await mountAt(PrescriptionView, '/pharmacy/prescriptions/01rx')
    await wrapper.find('.checkbox input').setValue(true)
    await button(wrapper, 'Yes, name and date of birth match')!.trigger('click')
    await wrapper.find('#plan-qty-01item').setValue('10')
    await button(wrapper, 'Dispense')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('.item.invalid').text()).toContain('Only 3 capsules of Amoxicillin in stock.')
  })
})

describe('BillPanel', () => {
  it('sends an M-Pesa prompt and polls until the bill is settled', async () => {
    vi.useFakeTimers()
    billingApi.getBill
      .mockResolvedValueOnce(bill())
      .mockResolvedValueOnce(bill({ status: 'settled', balance: 0, paid: 225, allowed_actions: [], payments: [{ id: 'p1', method: 'mpesa', status: 'success', amount: 225, mpesa_receipt: 'TKR1ABC2DE', reference: null, result_desc: null, paid_at: '2099-01-05T11:00:00+03:00', created_at: '2099-01-05T10:59:00+03:00' }] }))
    billingApi.payBillMpesa.mockResolvedValue({
      payment: { id: 'p1', method: 'mpesa', status: 'pending', amount: 225, mpesa_receipt: null, reference: null, result_desc: null, paid_at: null, created_at: '2099-01-05T10:59:00+03:00' },
      bill: bill({ payments: [{ id: 'p1', method: 'mpesa', status: 'pending', amount: 225, mpesa_receipt: null, reference: null, result_desc: null, paid_at: null, created_at: '2099-01-05T10:59:00+03:00' }] }),
    })
    const wrapper = mount(BillPanel, { props: { billId: '01bill' } })
    await flushPromises()
    await button(wrapper, 'M-Pesa')!.trigger('click')
    expect((wrapper.find('#bill-phone').element as HTMLInputElement).value).toBe('0712 000 001')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(billingApi.payBillMpesa).toHaveBeenCalledWith('01bill', '0712 000 001')
    expect(wrapper.text()).toContain('Waiting for the patient to enter their M-Pesa PIN')
    await vi.advanceTimersByTimeAsync(4000)
    await flushPromises()
    expect(wrapper.text()).toContain('The bill is paid in full.')
    expect(wrapper.text()).toContain('TKR1ABC2DE')
    expect(wrapper.emitted('settled')).toHaveLength(1)
    vi.useRealTimers()
  })

  it('needs a reason to waive', async () => {
    billingApi.getBill.mockResolvedValue(bill())
    const wrapper = mount(BillPanel, { props: { billId: '01bill' } })
    await flushPromises()
    await button(wrapper, 'Waive')!.trigger('click')
    await wrapper.find('form').trigger('submit')
    expect(billingApi.waiveBill).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Give a reason.')
  })

  it('explains a 409 while another M-Pesa prompt is open', async () => {
    billingApi.getBill.mockResolvedValue(bill())
    billingApi.payBillCash.mockRejectedValue(new ApiError('conflict', 409))
    const wrapper = mount(BillPanel, { props: { billId: '01bill' } })
    await flushPromises()
    await button(wrapper, 'Cash')!.trigger('click')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('An M-Pesa payment for this bill is in progress.')
  })

  it('shows no payment buttons without permission', async () => {
    billingApi.getBill.mockResolvedValue(bill({ allowed_actions: [] }))
    const wrapper = mount(BillPanel, { props: { billId: '01bill' } })
    await flushPromises()
    expect(button(wrapper, 'M-Pesa')).toBeUndefined()
    expect(wrapper.text()).toContain("You can't take payments with this account.")
  })
})
