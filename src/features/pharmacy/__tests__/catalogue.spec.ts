import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { Drug } from '@/api/pharmacy'
import { emptyDrugForm, formToDrugBody, validateDrugForm, validateStockForm } from '@/domain/pharmacy'
import { useAuthStore } from '@/stores/auth'
import DrugCatalogueView from '../DrugCatalogueView.vue'

vi.mock('@/api/pharmacy', () => ({
  listDrugs: vi.fn<typeof import('@/api/pharmacy').listDrugs>(),
  createDrug: vi.fn<typeof import('@/api/pharmacy').createDrug>(),
  updateDrug: vi.fn<typeof import('@/api/pharmacy').updateDrug>(),
  adjustStock: vi.fn<typeof import('@/api/pharmacy').adjustStock>(),
  listMovements: vi.fn<typeof import('@/api/pharmacy').listMovements>(async () => []),
}))

const api = vi.mocked(await import('@/api/pharmacy'))

// Fictional catalogue entry.
const amox: Drug = {
  code: 'AMOX500', name: 'Amoxicillin', generic_name: null, form: 'capsule', strength: '500mg', display_name: 'Amoxicillin 500mg capsule',
  unit: 'capsule', unit_price: 15, stock_quantity: 40, reorder_level: 100, low_stock: true, in_stock: true, is_active: true,
}

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/pharmacy/drugs', name: 'drug-catalogue', component: DrugCatalogueView },
      { path: '/pharmacy', name: 'pharmacy-queue', component: { template: '<div />' } },
    ],
  })
  await router.push('/pharmacy/drugs')
  const wrapper = mount(DrugCatalogueView, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

const button = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  useAuthStore().permissions = ['pharmacy.view', 'pharmacy.create', 'pharmacy.update']
  api.listDrugs.mockResolvedValue({ data: [amox], pagination: null })
})

describe('drug and stock forms', () => {
  it('validates a new drug and upper-cases the code', () => {
    const form = { ...emptyDrugForm(), code: 'amox 500', name: '', unit_price: '-1' }
    expect(validateDrugForm(form, true)).toEqual({ code: 'code', name: 'required', unit_price: 'number' })
    const ok = { ...emptyDrugForm(), code: 'amox500', name: 'Amoxicillin', unit_price: '15', stock_quantity: '200' }
    expect(validateDrugForm(ok, true)).toEqual({})
    expect(formToDrugBody(ok, true)).toMatchObject({ code: 'AMOX500', unit_price: 15, stock_quantity: 200 })
    expect(formToDrugBody(ok, false)).not.toHaveProperty('code')
  })

  it('needs a note for adjustments and positive numbers for restocks', () => {
    expect(validateStockForm({ reason: 'restock', change: '-5', note: '', reference: '' })).toEqual({ change: 'positive' })
    expect(validateStockForm({ reason: 'adjustment', change: '-5', note: '', reference: '' })).toEqual({ note: 'noteRequired' })
    expect(validateStockForm({ reason: 'adjustment', change: '0', note: 'x', reference: '' })).toEqual({ change: 'number' })
    expect(validateStockForm({ reason: 'adjustment', change: '-5', note: 'Expired', reference: '' })).toEqual({})
  })
})

describe('DrugCatalogueView', () => {
  it('lists drugs with price and a low-stock marker, and filters the reorder list', async () => {
    const wrapper = await render()
    expect(wrapper.text()).toContain('Amoxicillin 500mg capsule')
    expect(wrapper.text()).toContain('40 in stock')
    expect(wrapper.find('.status-badge.tone-warning').exists()).toBe(true)
    await wrapper.find('.filters .checkbox input').setValue(true)
    await flushPromises()
    expect(api.listDrugs).toHaveBeenLastCalledWith(expect.objectContaining({ low_stock: true }))
  })

  it('adds a drug with opening stock', async () => {
    api.createDrug.mockResolvedValue({ ...amox, code: 'PARA500', display_name: 'Paracetamol 500mg tablet' })
    const wrapper = await render()
    await button(wrapper, 'Add a drug')!.trigger('click')
    await wrapper.find('#drug-code').setValue('para500')
    await wrapper.find('#drug-name').setValue('Paracetamol')
    await wrapper.find('#drug-price').setValue('2')
    await wrapper.find('#drug-opening').setValue('500')
    await wrapper.find('form.drug-editor').trigger('submit')
    await flushPromises()
    expect(api.createDrug).toHaveBeenCalledWith(expect.objectContaining({ code: 'PARA500', name: 'Paracetamol', unit_price: 2, stock_quantity: 500 }))
    expect(wrapper.text()).toContain('Paracetamol 500mg tablet added to the catalogue.')
  })

  it('restocks from the stock panel and shows the new balance', async () => {
    api.adjustStock.mockResolvedValue({ ...amox, stock_quantity: 240, low_stock: false })
    const wrapper = await render()
    await button(wrapper, 'Stock')!.trigger('click')
    await flushPromises()
    await wrapper.find('#stock-change').setValue('200')
    await wrapper.find('#stock-ref').setValue('DN-1234')
    await wrapper.find('form.adjust').trigger('submit')
    await flushPromises()
    expect(api.adjustStock).toHaveBeenCalledWith('AMOX500', { change: 200, reason: 'restock', reference: 'DN-1234' })
    expect(wrapper.text()).toContain('Stock updated: 240 capsule on hand.')
  })

  it('explains a refused stock change', async () => {
    api.adjustStock.mockRejectedValue(new ApiError('validation', 422))
    const wrapper = await render()
    await button(wrapper, 'Stock')!.trigger('click')
    await flushPromises()
    await wrapper.find('#stock-reason').setValue('adjustment')
    await wrapper.find('#stock-change').setValue('-500')
    await wrapper.find('#stock-note').setValue('Count correction')
    await wrapper.find('form.adjust').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain("Stock can't go below zero")
  })

  it('hides add, edit and stock moves for view-only staff', async () => {
    useAuthStore().permissions = ['pharmacy.view']
    const wrapper = await render()
    expect(button(wrapper, 'Add a drug')).toBeUndefined()
    expect(button(wrapper, 'Edit')).toBeUndefined()
    await button(wrapper, 'Stock')!.trigger('click')
    await flushPromises()
    expect(wrapper.find('form.adjust').exists()).toBe(false)
    expect(wrapper.text()).toContain('Stock ledger')
  })
})
