import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import SlotPicker from '../SlotPicker.vue'

vi.mock('@/api/scheduling', () => ({ getAvailability: vi.fn<typeof import('@/api/scheduling').getAvailability>() }))
vi.mock('@/i18n/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/i18n/format')>()),
  hospitalToday: () => '2026-11-30',
}))

const api = await import('@/api/scheduling')

describe('SlotPicker', () => {
  beforeEach(() => {
    vi.mocked(api.getAvailability).mockReset()
    vi.mocked(api.getAvailability).mockResolvedValue({
      timezone: 'Africa/Nairobi',
      days: [
        {
          date: '2026-11-30',
          slots: [
            { start: '2026-11-30T08:00:00+03:00', end: '2026-11-30T08:30:00+03:00', remaining: 2, practitioners: [] },
            { start: '2026-11-30T08:30:00+03:00', end: '2026-11-30T09:00:00+03:00', remaining: 1, practitioners: [] },
          ],
        },
      ],
    })
  })

  it('asks for a department before loading', async () => {
    const wrapper = mount(SlotPicker)
    await flushPromises()
    expect(api.getAvailability).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Choose a department first.')
  })

  it('loads one week for "any doctor" and shows places left', async () => {
    const wrapper = mount(SlotPicker, { props: { department: 'general-opd' } })
    await flushPromises()
    expect(api.getAvailability).toHaveBeenCalledWith(
      { practitioner: undefined, department: 'general-opd', date_from: '2026-11-30', date_to: '2026-12-06' },
      expect.any(AbortSignal),
    )
    const slots = wrapper.findAll('.slot')
    expect(slots.map((s) => s.text())).toEqual(['08:00 · 2 left', '08:30 · 1 left'])
    expect(wrapper.find('button').attributes('disabled')).toBeDefined() // no weeks before today
  })

  it('selects a slot', async () => {
    const wrapper = mount(SlotPicker, { props: { department: 'general-opd', practitioner: '01doc' } })
    await flushPromises()
    await wrapper.findAll('.slot')[1]!.trigger('click')
    const emitted = wrapper.emitted('update:modelValue') ?? []
    expect(emitted[emitted.length - 1]).toEqual(['2026-11-30T08:30:00+03:00'])
  })

  it('uses a custom loader instead of the staff endpoint when given', async () => {
    const loader = vi.fn<typeof import('@/api/scheduling').getAvailability>().mockResolvedValue({
      timezone: 'Africa/Nairobi',
      days: [{ date: '2026-11-30', slots: [{ start: '2026-11-30T10:00:00+03:00', end: '2026-11-30T10:30:00+03:00', remaining: 1 }] }],
    })
    const wrapper = mount(SlotPicker, { props: { department: 'dental', loader } })
    await flushPromises()
    expect(api.getAvailability).not.toHaveBeenCalled()
    expect(loader).toHaveBeenCalledWith(
      { practitioner: undefined, department: 'dental', date_from: '2026-11-30', date_to: '2026-12-06' },
      expect.any(AbortSignal),
    )
    expect(wrapper.findAll('.slot')).toHaveLength(1)
  })
})
