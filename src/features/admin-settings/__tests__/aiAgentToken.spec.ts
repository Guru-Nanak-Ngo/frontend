import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ApiError } from '@/api/client'
import type { AiAgentTokenStatus } from '@/api/settings'
import AiAgentTokenPanel from '../AiAgentTokenPanel.vue'

vi.mock('@/api/settings', () => ({
  getAiAgentToken: vi.fn<typeof import('@/api/settings').getAiAgentToken>(),
  generateAiAgentToken: vi.fn<typeof import('@/api/settings').generateAiAgentToken>(),
  revokeAiAgentToken: vi.fn<typeof import('@/api/settings').revokeAiAgentToken>(),
}))
const api = await import('@/api/settings')

const none: AiAgentTokenStatus = { configured: false, created_at: null, last_used_at: null, expires_at: null, expired: false, account: null }
const active: AiAgentTokenStatus = {
  configured: true, created_at: '2026-11-29T12:00:00+03:00', last_used_at: null, expires_at: '2027-11-29T12:00:00+03:00', expired: false,
  account: { name: 'AI Booking Agent', email: 'ai-agent@gurunanak.system', status: 'active' },
}
const button = (w: ReturnType<typeof mount>, text: string) => w.findAll('button').find((b) => b.text().startsWith(text))

describe('AiAgentTokenPanel', () => {
  beforeEach(() => {
    for (const fn of Object.values(api)) vi.mocked(fn).mockReset()
  })

  it('generates a token with an expiry and shows it once, with copy', async () => {
    vi.mocked(api.getAiAgentToken).mockResolvedValue(none)
    vi.mocked(api.generateAiAgentToken).mockResolvedValue({ ...active, token: '12|demo-token', usage: { base_url: 'https://hms.test/api/v1', header: 'Authorization: Bearer <token>' } })
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {})
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const wrapper = mount(AiAgentTokenPanel)
    await flushPromises()
    expect(wrapper.text()).toContain('No token')

    await button(wrapper, 'Generate token')!.trigger('click')
    await wrapper.find('#agent-days').setValue('900')
    await button(wrapper, 'Generate token')!.trigger('click')
    expect(api.generateAiAgentToken).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Choose between 1 and 730 days.')

    await wrapper.find('#agent-days').setValue('365')
    await button(wrapper, 'Generate token')!.trigger('click')
    await flushPromises()
    expect(api.generateAiAgentToken).toHaveBeenCalledWith(365)
    expect((wrapper.find('#agent-token').element as HTMLInputElement).value).toBe('12|demo-token')
    // The hint names the env variable the voice agent reads (team request V5).
    expect(wrapper.text()).toContain('BACKEND_TOKEN=…')
    expect(wrapper.text()).toContain('https://hms.test/api/v1')
    expect(wrapper.text()).not.toContain('HMS_API_TOKEN')
    await button(wrapper, 'Copy')!.trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledWith('12|demo-token')

    await button(wrapper, 'I have copied it')!.trigger('click')
    expect(wrapper.find('#agent-token').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('12|demo-token')
    vi.unstubAllGlobals()
  })

  it('asks before rotating or revoking, and can make a token that never expires', async () => {
    vi.mocked(api.getAiAgentToken).mockResolvedValue(active)
    vi.mocked(api.generateAiAgentToken).mockResolvedValue({ ...active, token: '13|new' })
    vi.mocked(api.revokeAiAgentToken).mockResolvedValue(none)
    const wrapper = mount(AiAgentTokenPanel)
    await flushPromises()
    expect(wrapper.text()).toContain('ai-agent@gurunanak.system')

    await button(wrapper, 'Rotate token')!.trigger('click')
    expect(wrapper.text()).toContain('The old token stops working immediately')
    await wrapper.find('input[value="never"]').setValue(true)
    await button(wrapper, 'Yes, rotate now')!.trigger('click')
    await flushPromises()
    expect(api.generateAiAgentToken).toHaveBeenCalledWith(undefined)
    await button(wrapper, 'I have copied it')!.trigger('click')

    await button(wrapper, 'Revoke token')!.trigger('click')
    expect(api.revokeAiAgentToken).not.toHaveBeenCalled()
    await button(wrapper, 'Yes, revoke')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Token revoked.')
    expect(wrapper.text()).toContain('No token')
  })

  it('shows access denied without settings.update', async () => {
    vi.mocked(api.getAiAgentToken).mockRejectedValue(new ApiError('forbidden', 403))
    const wrapper = mount(AiAgentTokenPanel)
    await flushPromises()
    expect(button(wrapper, 'Generate token')).toBeUndefined()
  })
})
