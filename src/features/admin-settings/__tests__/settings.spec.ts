import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { SettingsGroup } from '@/api/settings'
import SettingsView from '../SettingsView.vue'
import { buildChanges, formFromGroup, inputKind, validateSettings } from '../settingsRules'

vi.mock('@/api/settings', () => ({
  listSettingsGroups: vi.fn<typeof import('@/api/settings').listSettingsGroups>(),
  getSettingsGroup: vi.fn<typeof import('@/api/settings').getSettingsGroup>(),
  saveSettingsGroup: vi.fn<typeof import('@/api/settings').saveSettingsGroup>(),
  testMpesa: vi.fn<typeof import('@/api/settings').testMpesa>(),
  rotateMpesaCallback: vi.fn<typeof import('@/api/settings').rotateMpesaCallback>(),
  testClaude: vi.fn<typeof import('@/api/settings').testClaude>(),
  testSpeech: vi.fn<typeof import('@/api/settings').testSpeech>(),
}))
const api = await import('@/api/settings')

const appointments: SettingsGroup = {
  group: 'appointments',
  label: 'Booking rules',
  can_update: true,
  values: { public_booking_enabled: true, max_days_ahead: 30, default_slot_minutes: 30 },
  schema: {
    public_booking_enabled: { type: 'bool', label: 'Public booking page enabled' },
    max_days_ahead: { type: 'int', label: 'Max days ahead', min: 1, max: 365 },
    default_slot_minutes: { type: 'int', label: 'Default slot', min: 5, max: 240 },
  },
}

const mpesa: SettingsGroup = {
  group: 'mpesa',
  label: 'M-Pesa',
  can_update: true,
  values: {
    enabled: false,
    environment: 'sandbox',
    consumer_key: { has_value: true, preview: '••••7890' },
    passkey: { has_value: false, preview: null },
    callback_url: 'https://example.test/api/v1/payments/mpesa/callback/xyz',
  },
  schema: {
    enabled: { type: 'bool', label: 'Enable' },
    environment: { type: 'enum', label: 'Environment', options: { sandbox: 'Sandbox', production: 'Production' } },
    consumer_key: { type: 'string', label: 'Consumer key', secret: true },
    passkey: { type: 'string', label: 'Passkey', secret: true },
  },
}

describe('settings rules', () => {
  it('picks an input for each schema type', () => {
    expect(inputKind({ type: 'bool' })).toBe('checkbox')
    expect(inputKind({ type: 'decimal' })).toBe('number')
    expect(inputKind({ type: 'enum' })).toBe('select')
    expect(inputKind({ type: 'text' })).toBe('textarea')
    expect(inputKind({ type: 'string', secret: true })).toBe('password')
  })

  it('sends only changed fields, with numbers as numbers', () => {
    const form = formFromGroup(appointments)
    expect(buildChanges(appointments, form)).toEqual({})
    form.values.max_days_ahead = '60'
    form.values.public_booking_enabled = false
    expect(buildChanges(appointments, form)).toEqual({ max_days_ahead: 60, public_booking_enabled: false })
  })

  it('keeps secrets unless replaced or cleared, and never pre-fills them', () => {
    const form = formFromGroup(mpesa)
    expect(form.values.consumer_key).toBe('')
    expect(buildChanges(mpesa, form)).toEqual({})
    form.values.passkey = ' new-pass '
    form.clearSecrets = ['consumer_key']
    expect(buildChanges(mpesa, form)).toEqual({ passkey: 'new-pass', consumer_key: null })
  })

  it('checks number limits from the schema', () => {
    const form = formFromGroup(appointments)
    form.values.max_days_ahead = '400'
    form.values.default_slot_minutes = '2.5'
    expect(validateSettings(appointments, form)).toEqual({
      max_days_ahead: 'settings.validation.max',
      default_slot_minutes: 'settings.validation.number',
    })
  })
})

describe('SettingsView', () => {
  async function render() {
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/admin/settings', component: SettingsView }] })
    await router.push('/admin/settings')
    const wrapper = mount(SettingsView, { global: { plugins: [router] } })
    await flushPromises()
    return { wrapper, router }
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    for (const fn of Object.values(api)) vi.mocked(fn).mockReset()
    vi.mocked(api.listSettingsGroups).mockResolvedValue({
      appointments: { label: 'Booking rules', can_update: true },
      mpesa: { label: 'M-Pesa', can_update: true },
    })
    vi.mocked(api.getSettingsGroup).mockImplementation(async (g) => (g === 'mpesa' ? mpesa : appointments))
  })

  it('shows a tab per group and the form from the schema', async () => {
    const { wrapper, router } = await render()
    expect(wrapper.findAll('[role="tab"]').map((t) => t.text())).toEqual(['Appointments', 'M-Pesa'])
    expect(wrapper.find('#setting-max_days_ahead').attributes('max')).toBe('365')
    expect(router.currentRoute.value.query.group).toBe('appointments')
  })

  it('saves only the changes', async () => {
    vi.mocked(api.saveSettingsGroup).mockResolvedValue({ data: appointments, changed: true })
    const { wrapper } = await render()
    await wrapper.find('#setting-max_days_ahead').setValue('45')
    expect(wrapper.text()).toContain('1 unsaved change(s)')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(api.saveSettingsGroup).toHaveBeenCalledWith('appointments', { max_days_ahead: 45 })
    expect(wrapper.text()).toContain('Settings saved.')
  })

  it('shows saved secrets only as a preview and rotates the callback URL after confirm', async () => {
    vi.mocked(api.rotateMpesaCallback).mockResolvedValue({ callback_url: 'https://example.test/new' })
    const { wrapper } = await render()
    await wrapper.findAll('[role="tab"]')[1]!.trigger('click')
    await flushPromises()
    const key = wrapper.find('#setting-consumer_key')
    expect((key.element as HTMLInputElement).value).toBe('')
    expect(key.attributes('placeholder')).toContain('••••7890')
    expect(key.attributes('type')).toBe('password')

    await wrapper.findAll('button').find((b) => b.text() === 'Rotate callback URL')!.trigger('click')
    expect(api.rotateMpesaCallback).not.toHaveBeenCalled()
    await wrapper.findAll('button').find((b) => b.text() === 'Yes, rotate now')!.trigger('click')
    await flushPromises()
    expect(api.rotateMpesaCallback).toHaveBeenCalled()
    expect(wrapper.text()).toContain('https://example.test/new')
  })

  it('is read-only without update permission', async () => {
    vi.mocked(api.getSettingsGroup).mockResolvedValue({ ...appointments, can_update: false })
    const { wrapper } = await render()
    expect(wrapper.text()).toContain('You can view these settings but not change them.')
    expect(wrapper.find('#setting-max_days_ahead').attributes('disabled')).toBeDefined()
    expect(wrapper.findAll('button').some((b) => b.text() === 'Save changes')).toBe(false)
  })
})

describe('SettingsView AI tab', () => {
  const ai: SettingsGroup = {
    group: 'ai',
    label: 'AI consultation notes',
    can_update: true,
    values: { notes_enabled: false, anthropic_api_key: { has_value: true, preview: '••••abcd' }, azure_speech_region: 'southafricanorth' },
    schema: {
      notes_enabled: { type: 'bool', label: 'Enable AI consultation notes' },
      anthropic_api_key: { type: 'string', label: 'Anthropic (Claude) API key', secret: true },
      azure_speech_region: { type: 'string', label: 'Azure Speech region' },
    },
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    for (const fn of Object.values(api)) vi.mocked(fn).mockReset()
    vi.mocked(api.listSettingsGroups).mockResolvedValue({
      lab: { label: 'Laboratory', can_update: true },
      ai: { label: 'AI consultation notes', can_update: true },
    })
    vi.mocked(api.getSettingsGroup).mockResolvedValue(ai)
  })

  it('labels the Pharmacy tab in the user language, whatever the backend calls it', async () => {
    vi.mocked(api.listSettingsGroups).mockResolvedValue({ pharmacy: { label: 'pharmacy', can_update: true } })
    vi.mocked(api.getSettingsGroup).mockResolvedValue({ ...ai, group: 'pharmacy', label: 'pharmacy' })
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/admin/settings', component: SettingsView }] })
    await router.push('/admin/settings')
    const wrapper = mount(SettingsView, { global: { plugins: [router] } })
    await flushPromises()
    expect(wrapper.findAll('[role="tab"]').map((t) => t.text())).toEqual(['Pharmacy'])
  })

  it('names the new tabs, warns about outside processors and tests both connections', async () => {
    vi.mocked(api.testClaude).mockResolvedValue({ connected: true, model: 'claude-opus-5-5' })
    vi.mocked(api.testSpeech).mockRejectedValue(new ApiError('validation', 422))
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/admin/settings', component: SettingsView }] })
    await router.push('/admin/settings?group=ai')
    const wrapper = mount(SettingsView, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.findAll('[role="tab"]').map((t) => t.text())).toEqual(['Laboratory', 'AI notes'])
    expect(wrapper.text()).toContain('outside the hospital network')
    const button = (label: string) => wrapper.findAll('button').find((b) => b.text() === label)!

    await button('Test Claude connection').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Connected to Claude (claude-opus-5-5).')

    await button('Test Azure Speech connection').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('The Azure Speech key or region was rejected or is not set.')

    await wrapper.find('#setting-azure_speech_region').setValue('westeurope')
    expect(button('Test Claude connection').attributes('disabled')).toBeDefined()
  })
})
