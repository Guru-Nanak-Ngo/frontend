import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import QrScanInput from '../QrScanInput.vue'

const camera = vi.hoisted(() => ({
  hasCamera: true,
  onDecode: null as null | ((r: { data: string }) => void),
  start: vi.fn<() => Promise<void>>(async () => {}),
  stop: vi.fn<() => void>(),
  destroy: vi.fn<() => void>(),
}))

vi.mock('qr-scanner', () => {
  class FakeScanner {
    static hasCamera = async () => camera.hasCamera
    constructor(_video: HTMLVideoElement, onDecode: (r: { data: string }) => void) {
      camera.onDecode = onDecode
    }
    start = camera.start
    stop = camera.stop
    destroy = camera.destroy
  }
  return { default: FakeScanner }
})

describe('QrScanInput', () => {
  beforeEach(() => {
    camera.hasCamera = true
    camera.onDecode = null
    camera.start.mockClear()
    camera.stop.mockClear()
  })

  it('emits a USB-scanner / typed value on Enter and clears the field', async () => {
    const wrapper = mount(QrScanInput)
    const input = wrapper.find('input')
    await input.setValue('GNH-TAG-000123')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('scan')).toEqual([['GNH-TAG-000123']])
    expect((input.element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).toContain('Card read.')
  })

  it('emits a typed card number with the Look up button', async () => {
    const wrapper = mount(QrScanInput)
    await wrapper.find('input').setValue('  gnh tag 124 ')
    await wrapper.findAll('button').find((b) => b.text() === 'Look up')!.trigger('click')
    expect(wrapper.emitted('scan')).toEqual([['gnh tag 124']])
  })

  it('ignores a duplicate read and rejects implausible input', async () => {
    const wrapper = mount(QrScanInput)
    const input = wrapper.find('input')
    for (let i = 0; i < 2; i++) {
      await input.setValue('GNH-TAG-000123')
      await input.trigger('keydown', { key: 'Enter' })
    }
    expect(wrapper.emitted('scan')).toHaveLength(1)
    await input.setValue('12')
    await input.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('scan')).toHaveLength(1)
    expect(wrapper.text()).toContain("doesn't look like a card number")
  })

  it('reads a QR code from the camera and stops it', async () => {
    const wrapper = mount(QrScanInput)
    await wrapper.findAll('button').find((b) => b.text() === 'Use camera')!.trigger('click')
    await flushPromises()
    expect(camera.start).toHaveBeenCalled()
    expect(wrapper.text()).toContain('Point the camera')
    camera.onDecode?.({ data: 'opaque-token-9f3a' })
    await flushPromises()
    expect(wrapper.emitted('scan')).toEqual([['opaque-token-9f3a']])
    expect(camera.stop).toHaveBeenCalled()
  })

  it('falls back clearly when there is no camera', async () => {
    camera.hasCamera = false
    const wrapper = mount(QrScanInput)
    await wrapper.findAll('button').find((b) => b.text() === 'Use camera')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('No camera found')
  })
})
