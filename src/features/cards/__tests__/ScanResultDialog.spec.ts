import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import type { ScanResult } from '@/api/tags'
import ScanResultDialog from '@/components/ScanResultDialog.vue'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/api/tags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/tags')>()),
  scanTag: vi.fn<typeof import('@/api/tags').scanTag>(),
}))
const tags = await import('@/api/tags')

// Fictional data only.
function result(status: string, patient: boolean, alerts: ScanResult['alerts'] = []): ScanResult {
  return {
    tag: { id: '01tag', code: 'GNH-TAG-000123', status, has_rfid: false },
    patient: patient
      ? { id: '01pat', patient_no: 'GNH-000123', full_name: 'Demo Patient', gender: 'female', date_of_birth: '1990-04-12', age: 36, phone: null }
      : null,
    visit: patient
      ? {
          id: '01visit',
          visit_no: 'V-000042',
          type: 'outpatient',
          status: 'active',
          location: 'Triage',
          department: null,
          practitioner: null,
          opened_at: null,
          closed_at: null,
          active_tags: [],
          allowed_actions: [],
        }
      : null,
    appointments_today: [],
    alerts,
  }
}

async function scan(value = 'GNH-TAG-000123') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<div />' } },
      { path: '/patients/:id', name: 'patient', component: { template: '<div />' } },
      { path: '/appointments/:id', name: 'appointment', component: { template: '<div />' } },
      { path: '/triage/:id', name: 'visit-triage', component: { template: '<div />' } },
    ],
  })
  const wrapper = mount(ScanResultDialog, { props: { open: true }, global: { plugins: [router], stubs: { teleport: true } } })
  await flushPromises()
  const input = wrapper.find('#scan-value')
  await input.setValue(value)
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
  return wrapper
}

function hasRecordLink(wrapper: Awaited<ReturnType<typeof scan>>) {
  return wrapper.findAll('a').some((a) => a.attributes('href') === '/patients/01pat')
}

describe('ScanResultDialog', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.roles = ['nurse']
    auth.permissions = ['tags.scan', 'patients.view', 'appointments.view']
    vi.mocked(tags.scanTag).mockReset()
  })

  it('active: shows the patient but opens nothing until identity is confirmed', async () => {
    vi.mocked(tags.scanTag).mockResolvedValue(result('assigned', true))
    const wrapper = await scan()
    expect(tags.scanTag).toHaveBeenCalledWith('GNH-TAG-000123', 'triage')
    expect(wrapper.find('.patient-banner').text()).toContain('Demo Patient')
    expect(wrapper.text()).toContain('Confirm identity before you continue')
    expect(hasRecordLink(wrapper)).toBe(false)

    await wrapper.findAll('button').find((b) => b.text().startsWith('Yes, name'))!.trigger('click')
    expect(hasRecordLink(wrapper)).toBe(true)
    expect(wrapper.text()).toContain('V-000042')
  })

  it('offers Triage after confirmation when the visit allows recording vitals', async () => {
    const r = result('assigned', true)
    r.visit!.allowed_actions = ['record_vitals']
    vi.mocked(tags.scanTag).mockResolvedValue(r)
    const wrapper = await scan()
    expect(wrapper.findAll('a').some((a) => a.attributes('href') === '/triage/01visit')).toBe(false)
    await wrapper.findAll('button').find((b) => b.text().startsWith('Yes, name'))!.trigger('click')
    expect(wrapper.findAll('a').some((a) => a.attributes('href') === '/triage/01visit')).toBe(true)
  })

  it('active but details do not match: blocks and opens nothing', async () => {
    vi.mocked(tags.scanTag).mockResolvedValue(result('assigned', true))
    const wrapper = await scan()
    await wrapper.findAll('button').find((b) => b.text().startsWith("No, they don't"))!.trigger('click')
    expect(wrapper.find('.blocking').text()).toContain('Do not continue')
    expect(hasRecordLink(wrapper)).toBe(false)
  })

  it('unassigned: send to front office, no patient', async () => {
    vi.mocked(tags.scanTag).mockResolvedValue(result('available', false, [{ level: 'info', message: 'x' }]))
    const wrapper = await scan()
    expect(wrapper.text()).toContain('Card not linked. Send the patient to front office.')
    expect(wrapper.find('.patient-banner').exists()).toBe(false)
  })

  it('void (lost): blocking with the backend reason, nothing opens', async () => {
    vi.mocked(tags.scanTag).mockResolvedValue(
      result('lost', false, [{ level: 'danger', message: 'This tag was reported lost on 28 Nov 2026 14:10.' }]),
    )
    const wrapper = await scan()
    const block = wrapper.find('.blocking')
    expect(block.text()).toContain('Card void. Do not use this card.')
    expect(block.text()).toContain('reported lost on 28 Nov 2026')
    expect(wrapper.find('.patient-banner').exists()).toBe(false)
  })

  it('expired: blocking with the discharge date, nothing opens even if a patient came back', async () => {
    const expired = result('expired', true)
    expired.visit!.closed_at = '2026-11-28T16:00:00+03:00'
    vi.mocked(tags.scanTag).mockResolvedValue(expired)
    const wrapper = await scan()
    expect(wrapper.find('.blocking').text()).toContain('Card expired: patient discharged')
    expect(wrapper.find('.patient-banner').exists()).toBe(false)
    expect(hasRecordLink(wrapper)).toBe(false)
  })

  it('not found, no permission and network errors: clear message, nothing opens', async () => {
    for (const [err, text] of [
      [new ApiError('not_found', 404), 'This card is not registered.'],
      [new ApiError('forbidden', 403), "You don't have permission to scan cards."],
      [new ApiError('network', null), 'Cannot reach the server.'],
    ] as const) {
      vi.mocked(tags.scanTag).mockRejectedValueOnce(err)
      const wrapper = await scan()
      expect(wrapper.find('.state.error').text()).toContain(text)
      expect(wrapper.find('.patient-banner').exists()).toBe(false)
    }
  })
})
