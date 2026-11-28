import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { ScanResult } from '@/api/tags'
import ReplaceCardPanel from '@/components/ReplaceCardPanel.vue'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/api/tags', () => ({
  scanTag: vi.fn<typeof import('@/api/tags').scanTag>(),
  pairTag: vi.fn<typeof import('@/api/tags').pairTag>(),
  markTagLost: vi.fn<typeof import('@/api/tags').markTagLost>(),
  retireTag: vi.fn<typeof import('@/api/tags').retireTag>(),
}))
const tags = await import('@/api/tags')

function check(status: string, id = '01new'): ScanResult {
  return { tag: { id, code: 'GNH-TAG-000200', status, has_rfid: false }, patient: null, visit: null, appointments_today: [], alerts: [] }
}

async function render() {
  const wrapper = mount(ReplaceCardPanel, { props: { patientId: '01pat', oldCard: { id: '01old', code: 'GNH-TAG-000123' } } })
  await flushPromises()
  return wrapper
}

async function scanNew(wrapper: Awaited<ReturnType<typeof render>>, value = 'GNH-TAG-000200') {
  const input = wrapper.find('#replace-value')
  await input.setValue(value)
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

describe('ReplaceCardPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    useAuthStore().permissions = ['tags.assign', 'tags.scan']
    for (const fn of Object.values(tags)) if (typeof fn === 'function') vi.mocked(fn).mockReset()
  })

  it('requires a reason before anything is sent', async () => {
    const wrapper = await render()
    await scanNew(wrapper)
    expect(tags.scanTag).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Enter the reason before scanning the new card.')
  })

  it('links the new card, then voids the old one with the reason', async () => {
    vi.mocked(tags.scanTag).mockResolvedValue(check('available'))
    vi.mocked(tags.pairTag).mockResolvedValue({ id: '01new', code: 'GNH-TAG-000200', status: 'assigned', has_rfid: false })
    const wrapper = await render()
    await wrapper.find('#replace-reason').setValue('Lost on the ward')
    await scanNew(wrapper)

    expect(tags.pairTag).toHaveBeenCalledWith({ value: 'GNH-TAG-000200', patient_id: '01pat', replace: true })
    expect(tags.markTagLost).toHaveBeenCalledWith('01old', 'Lost on the ward')
    expect(vi.mocked(tags.pairTag).mock.invocationCallOrder[0]!).toBeLessThan(vi.mocked(tags.markTagLost).mock.invocationCallOrder[0]!)
    expect(wrapper.text()).toContain('New card GNH-TAG-000200 linked. Old card GNH-TAG-000123 is void.')
  })

  it('retires a damaged card when allowed to manage cards', async () => {
    useAuthStore().permissions = ['tags.assign', 'tags.scan', 'tags.manage']
    vi.mocked(tags.scanTag).mockResolvedValue(check('available'))
    vi.mocked(tags.pairTag).mockResolvedValue({ id: '01new', code: 'GNH-TAG-000200', status: 'assigned', has_rfid: false })
    const wrapper = await render()
    await wrapper.findAll('input[type="radio"]')[1]!.setValue(true)
    await wrapper.find('#replace-reason').setValue('Wristband torn')
    await scanNew(wrapper)
    expect(tags.retireTag).toHaveBeenCalledWith('01old', 'Wristband torn')
    expect(tags.markTagLost).not.toHaveBeenCalled()
  })

  it('refuses a new card that is active, void or the same card, and changes nothing', async () => {
    const wrapper = await render()
    await wrapper.find('#replace-reason').setValue('Lost')
    for (const [res, text] of [
      [check('assigned'), 'already active for another patient'],
      [check('lost'), 'expired or void'],
      [check('available', '01old'), 'same card'],
    ] as const) {
      vi.mocked(tags.scanTag).mockResolvedValueOnce(res)
      await scanNew(wrapper, `GNH-TAG-00${Math.random().toString().slice(2, 6)}`)
      expect(wrapper.find('.warning').text()).toContain(text)
    }
    expect(tags.pairTag).not.toHaveBeenCalled()
    expect(tags.markTagLost).not.toHaveBeenCalled()
  })
})
