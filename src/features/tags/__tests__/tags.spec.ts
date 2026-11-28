import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { Tag } from '@/api/tags'
import QrLabelSheet from '@/components/QrLabelSheet.vue'
import { useAuthStore } from '@/stores/auth'
import { usePrintQueue } from '@/stores/printQueue'
import TagDetailView from '../TagDetailView.vue'
import TagInventoryView from '../TagInventoryView.vue'

vi.mock('@/api/tags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/tags')>()),
  listTags: vi.fn<typeof import('@/api/tags').listTags>(),
  getTag: vi.fn<typeof import('@/api/tags').getTag>(),
  generateTags: vi.fn<typeof import('@/api/tags').generateTags>(),
  registerTag: vi.fn<typeof import('@/api/tags').registerTag>(),
  updateTag: vi.fn<typeof import('@/api/tags').updateTag>(),
  releaseTag: vi.fn<typeof import('@/api/tags').releaseTag>(),
  markTagLost: vi.fn<typeof import('@/api/tags').markTagLost>(),
  retireTag: vi.fn<typeof import('@/api/tags').retireTag>(),
}))
vi.mock('qrcode', () => ({
  default: { toString: vi.fn<(value: string) => Promise<string>>(async (value) => `<svg data-value="${value}"></svg>`) },
}))
const api = await import('@/api/tags')

// Fictional data only.
function tag(n: number, overrides: Partial<Tag> = {}): Tag {
  const code = `GNH-TAG-${String(n).padStart(6, '0')}`
  return {
    id: `01card${n}`,
    code,
    qr_payload: code,
    rfid_uid: null,
    has_rfid: false,
    label: 'Batch A',
    status: 'available',
    lost_at: null,
    paired_to: null,
    created_at: '2026-11-29T08:00:00+03:00',
    ...overrides,
  }
}

function router() {
  const stub = { template: '<div />' }
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'tag-inventory', component: stub },
      { path: '/print', name: 'tag-print', component: stub },
      { path: '/tags/:id', name: 'tag-detail', component: stub },
      { path: '/patients/:id', name: 'patient', component: stub },
    ],
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  for (const fn of Object.values(api)) if (typeof fn === 'function' && 'mockReset' in fn) vi.mocked(fn).mockReset()
})

describe('TagInventoryView', () => {
  beforeEach(() => {
    useAuthStore().permissions = ['tags.view', 'tags.manage']
    vi.mocked(api.listTags).mockResolvedValue({ data: [tag(1), tag(2)], pagination: null, counts: { available: 2, lost: 1 } })
  })

  it('shows counts per state and the cards', async () => {
    const wrapper = mount(TagInventoryView, { global: { plugins: [router()] } })
    await flushPromises()
    const counts = wrapper.findAll('.count .n').map((n) => n.text())
    expect(counts).toEqual(['3', '2', '0', '1', '0'])
    expect(wrapper.text()).toContain('GNH-TAG-000001')
  })

  it('rejects a count outside 1–200 without calling the backend', async () => {
    const wrapper = mount(TagInventoryView, { global: { plugins: [router()] } })
    await flushPromises()
    await wrapper.find('#batch-count').setValue('500')
    await wrapper.find('form.create-box').trigger('submit')
    expect(api.generateTags).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Choose between 1 and 200.')
  })

  it('generates a batch, shows the range and offers to print it', async () => {
    vi.mocked(api.generateTags).mockResolvedValue([tag(201), tag(202), tag(203)])
    const r = router()
    const wrapper = mount(TagInventoryView, { global: { plugins: [r] } })
    await flushPromises()
    await wrapper.find('#batch-count').setValue('3')
    await wrapper.find('#batch-label').setValue('Batch B')
    await wrapper.find('form.create-box').trigger('submit')
    await flushPromises()
    expect(api.generateTags).toHaveBeenCalledWith(3, 'Batch B')
    expect(wrapper.text()).toContain('3 cards created (GNH-TAG-000201 – GNH-TAG-000203).')
    await wrapper.find('.create-box .notice button').trigger('click')
    await flushPromises()
    expect(r.currentRoute.value.name).toBe('tag-print')
    expect(r.currentRoute.value.query).toEqual({ label: 'Batch B' })
  })

  it('registers an RFID card from the reader and shows a rejected chip', async () => {
    vi.mocked(api.registerTag).mockResolvedValueOnce(tag(300, { has_rfid: true }))
    vi.mocked(api.registerTag).mockRejectedValueOnce(
      new ApiError('validation', 422, null, { rfid_uid: ['This RFID card is already registered.'] }),
    )
    const wrapper = mount(TagInventoryView, { global: { plugins: [router()] } })
    await flushPromises()
    const input = wrapper.find('#rfid-value')
    await input.setValue('04A1B2C3')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(api.registerTag).toHaveBeenCalledWith({ rfid_uid: '04A1B2C3' })
    expect(wrapper.text()).toContain('Card GNH-TAG-000300 registered.')
    await input.setValue('04D4E5F6')
    await input.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.find('.warning').text()).toBe('This RFID card is already registered.')
  })

  it('puts the selected cards in the print queue', async () => {
    const r = router()
    const wrapper = mount(TagInventoryView, { global: { plugins: [r] } })
    await flushPromises()
    await wrapper.findAll('tbody input[type=checkbox]')[1]!.setValue(true)
    await wrapper.find('.list-actions button').trigger('click')
    await flushPromises()
    expect(usePrintQueue().cards.map((c) => c.code)).toEqual(['GNH-TAG-000002'])
    expect(r.currentRoute.value.name).toBe('tag-print')
  })

  it('hides card creation from staff who cannot manage cards', async () => {
    useAuthStore().permissions = ['tags.view']
    const wrapper = mount(TagInventoryView, { global: { plugins: [router()] } })
    await flushPromises()
    expect(wrapper.find('.create').exists()).toBe(false)
  })
})

describe('TagDetailView', () => {
  const linked = tag(5, {
    status: 'assigned',
    paired_to: {
      patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient' },
      visit: { id: '01visit', visit_no: 'V-000042' },
      assigned_at: '2026-11-29T09:00:00+03:00',
    },
    history: [
      {
        patient: { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient' },
        visit: { id: '01visit', visit_no: 'V-000042' },
        assigned_at: '2026-11-29T09:00:00+03:00',
        assigned_by: 'Demo Receptionist',
        released_at: null,
        released_by: null,
        release_reason: null,
      },
    ],
  } as Partial<Tag>)

  it('shows the pairing history and asks before marking lost', async () => {
    useAuthStore().permissions = ['tags.view', 'tags.assign']
    vi.mocked(api.getTag).mockResolvedValue(linked)
    vi.mocked(api.markTagLost).mockResolvedValue()
    const wrapper = mount(TagDetailView, { props: { id: '01card5' }, global: { plugins: [router()] } })
    await flushPromises()
    expect(wrapper.find('.history tbody').text()).toContain('GNH-000123')
    expect(wrapper.find('.history tbody').text()).toContain('Still linked')

    const buttons = wrapper.findAll('.actions button').map((b) => b.text())
    expect(buttons).toEqual(['Release from patient', 'Mark lost'])
    await wrapper.findAll('.actions button')[1]!.trigger('click')
    expect(api.markTagLost).not.toHaveBeenCalled()
    await wrapper.find('#action-note').setValue('Dropped in car park')
    await wrapper.find('.confirm-panel').trigger('submit')
    await flushPromises()
    expect(api.markTagLost).toHaveBeenCalledWith('01card5', 'Dropped in car park')
    expect(wrapper.text()).toContain('Card marked as lost.')
  })

  it('offers edit and retire only with tags.manage', async () => {
    useAuthStore().permissions = ['tags.view', 'tags.manage']
    vi.mocked(api.getTag).mockResolvedValue(tag(6))
    const wrapper = mount(TagDetailView, { props: { id: '01card6' }, global: { plugins: [router()] } })
    await flushPromises()
    expect(wrapper.findAll('.actions button').map((b) => b.text())).toEqual(['Edit batch or chip', 'Retire card'])
  })
})

describe('QrLabelSheet', () => {
  it('draws one QR per item from the opaque value and captions it with the card number', async () => {
    const items = [1, 2, 3].map((n) => ({ key: `k${n}`, value: `GNH-TAG-00000${n}`, caption: `GNH-TAG-00000${n}` }))
    const wrapper = mount(QrLabelSheet, { props: { items } })
    await flushPromises()
    expect(wrapper.emitted('ready')).toHaveLength(1)
    expect(wrapper.findAll('.qr svg').map((s) => s.attributes('data-value'))).toEqual(items.map((i) => i.value))
    expect(wrapper.findAll('.caption').map((c) => c.text())).toEqual(items.map((i) => i.caption))
    expect(wrapper.classes()).toContain('layout-card')
    await wrapper.setProps({ layout: 'sticker' })
    expect(wrapper.classes()).toContain('layout-sticker')
    wrapper.unmount()
  })
})
