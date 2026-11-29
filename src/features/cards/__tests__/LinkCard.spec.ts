import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/api/client'
import type { ScanResult, Visit } from '@/api/tags'
import LinkCardPanel from '@/components/LinkCardPanel.vue'
import PatientCardSection from '@/components/PatientCardSection.vue'
import { useAuthStore } from '@/stores/auth'

vi.mock('@/api/tags', () => ({
  scanTag: vi.fn<typeof import('@/api/tags').scanTag>(),
  pairTag: vi.fn<typeof import('@/api/tags').pairTag>(),
  markTagLost: vi.fn<typeof import('@/api/tags').markTagLost>(),
  retireTag: vi.fn<typeof import('@/api/tags').retireTag>(),
  listPatientVisits: vi.fn<typeof import('@/api/tags').listPatientVisits>(),
}))
const tags = await import('@/api/tags')

function check(status: string): ScanResult {
  return { tag: { id: '01card', code: 'GNH-TAG-000300', status, has_rfid: false }, patient: null, visit: null, appointments_today: [], alerts: [] }
}

function visit(overrides: Partial<Visit> = {}): Visit {
  return {
    id: '01visit',
    visit_no: 'V-000042',
    type: 'outpatient',
    status: 'active',
    location: null,
    department: null,
    practitioner: null,
    opened_at: null,
    closed_at: null,
    active_tags: [],
    allowed_actions: [],
    ...overrides,
  }
}

async function scanInto(wrapper: ReturnType<typeof mount>, value = 'GNH-TAG-000300') {
  const input = wrapper.find('#link-value')
  await input.setValue(value)
  await input.trigger('keydown', { key: 'Enter' })
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
  useAuthStore().permissions = ['tags.assign', 'tags.scan', 'visits.view']
  for (const fn of Object.values(tags)) if (typeof fn === 'function') vi.mocked(fn).mockReset()
})

describe('LinkCardPanel', () => {
  it('links an unassigned card to the patient and shows the card number', async () => {
    vi.mocked(tags.scanTag).mockResolvedValue(check('available'))
    vi.mocked(tags.pairTag).mockResolvedValue({ id: '01card', code: 'GNH-TAG-000300', status: 'assigned', has_rfid: false })
    const wrapper = mount(LinkCardPanel, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await scanInto(wrapper)
    expect(tags.pairTag).toHaveBeenCalledWith({ value: 'GNH-TAG-000300', patient_id: '01pat' })
    expect(wrapper.find('.notice').text()).toBe('Card GNH-TAG-000300 linked to Demo Patient.')
    expect(wrapper.emitted('linked')).toEqual([['GNH-TAG-000300']])
  })

  it('refuses a card that is already active, expired or void, without pairing', async () => {
    for (const [status, text] of [
      ['assigned', 'already active'],
      ['lost', 'expired or void'],
      ['retired', 'expired or void'],
      ['expired', 'expired or void'],
    ] as const) {
      vi.mocked(tags.scanTag).mockResolvedValueOnce(check(status))
      const wrapper = mount(LinkCardPanel, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
      await scanInto(wrapper)
      expect(wrapper.find('.warning').text()).toContain(text)
    }
    expect(tags.pairTag).not.toHaveBeenCalled()
  })

  it('explains when the patient already has a card, or has no open visit', async () => {
    vi.mocked(tags.scanTag).mockResolvedValue(check('available'))
    vi.mocked(tags.pairTag).mockRejectedValueOnce(new ApiError('conflict', 409))
    let wrapper = mount(LinkCardPanel, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await scanInto(wrapper)
    expect(wrapper.find('.warning').text()).toContain('already has an active card')

    vi.mocked(tags.pairTag).mockRejectedValueOnce(new ApiError('validation', 422))
    wrapper = mount(LinkCardPanel, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await scanInto(wrapper, 'GNH-TAG-000301')
    expect(wrapper.find('.warning').text()).toContain('Check them in first')
  })
})

describe('PatientCardSection', () => {
  it('shows the current card with Replace (front office) and reports it for the banner', async () => {
    useAuthStore().permissions = ['tags.assign', 'tags.manage', 'tags.scan', 'visits.view']
    vi.mocked(tags.listPatientVisits).mockResolvedValue([visit({ active_tags: [{ id: '01card', code: 'GNH-TAG-000123', has_rfid: false }] })])
    const wrapper = mount(PatientCardSection, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    expect(wrapper.text()).toContain('GNH-TAG-000123')
    expect(wrapper.text()).toContain('Replace card')
    expect(wrapper.emitted('card')).toEqual([[{ code: 'GNH-TAG-000123', state: 'active' }]])
  })

  it('hides Replace from staff who can link but not manage cards (e.g. nurses)', async () => {
    vi.mocked(tags.listPatientVisits).mockResolvedValue([visit({ active_tags: [{ id: '01card', code: 'GNH-TAG-000123', has_rfid: false }] })])
    const wrapper = mount(PatientCardSection, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    expect(wrapper.text()).toContain('GNH-TAG-000123')
    expect(wrapper.text()).not.toContain('Replace card')
  })

  it('shows the card without a "no open visit" note to staff who cannot replace it (e.g. doctors)', async () => {
    useAuthStore().permissions = ['visits.view']
    vi.mocked(tags.listPatientVisits).mockResolvedValue([visit({ active_tags: [{ id: '01card', code: 'GNH-TAG-000123', has_rfid: false }] })])
    const wrapper = mount(PatientCardSection, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    expect(wrapper.text()).toContain('GNH-TAG-000123')
    expect(wrapper.text()).not.toContain('No open visit')
  })

  it('offers Link card when the open visit has no card', async () => {
    vi.mocked(tags.listPatientVisits).mockResolvedValue([visit()])
    const wrapper = mount(PatientCardSection, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    expect(wrapper.find('#link-value').exists()).toBe(true)
  })

  it('lets a walk-in open a visit and link a card in one step', async () => {
    useAuthStore().permissions = ['tags.assign', 'tags.scan', 'visits.view', 'visits.open']
    vi.mocked(tags.listPatientVisits).mockResolvedValue([])
    vi.mocked(tags.scanTag).mockResolvedValue(check('available'))
    vi.mocked(tags.pairTag).mockResolvedValue({ id: '01card', code: 'GNH-TAG-000300', status: 'assigned', has_rfid: false })
    const wrapper = mount(PatientCardSection, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    const open = wrapper.findAll('button').find((b) => b.text() === 'Open visit and link card')
    expect(open).toBeDefined()
    await open!.trigger('click')
    await scanInto(wrapper)
    const confirm = wrapper.findAll('button').find((b) => b.text().startsWith('Link'))
    if (confirm) await confirm.trigger('click')
    await flushPromises()
    expect(tags.pairTag).toHaveBeenCalledWith({ value: 'GNH-TAG-000300', patient_id: '01pat', open_visit: true })
  })

  it('prompts to collect the card after a recent checkout', async () => {
    const closed = new Date(Date.now() - 3600 * 1000).toISOString()
    vi.mocked(tags.listPatientVisits).mockResolvedValue([visit({ status: 'checked_out', closed_at: closed })])
    const wrapper = mount(PatientCardSection, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    expect(wrapper.find('.warning').text()).toContain('collect it from the patient')
    expect(wrapper.find('#link-value').exists()).toBe(false)
  })
})
