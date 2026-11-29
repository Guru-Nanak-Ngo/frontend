import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { VisitDetail } from '@/api/visits'
import { useAuthStore } from '@/stores/auth'
import AdmitPatientPanel from '../AdmitPatientPanel.vue'

vi.mock('@/api/visits', () => ({
  openVisit: vi.fn<typeof import('@/api/visits').openVisit>(),
  updateVisit: vi.fn<typeof import('@/api/visits').updateVisit>(),
}))
vi.mock('@/api/departments', () => ({
  listDepartments: vi.fn<typeof import('@/api/departments').listDepartments>(async () => [
    { slug: 'maternity', name: 'Maternity', description: null, is_active: true, is_public: true, default_slot_minutes: 30, sort_order: 1 },
  ]),
}))
vi.mock('@/api/scheduling', () => ({
  listPractitioners: vi.fn<typeof import('@/api/scheduling').listPractitioners>(async () => []),
}))

const visitsApi = vi.mocked(await import('@/api/visits'))

// Fictional data only.
function visit(overrides: Partial<VisitDetail> = {}): VisitDetail {
  return {
    id: '01visit', visit_no: 'V-000050', type: 'inpatient', status: 'active', location: 'Maternity Ward, Bed 4', department: null,
    practitioner: null, opened_at: '2099-01-05T08:50:00+03:00', closed_at: null, active_tags: [], allowed_actions: ['update', 'checkout'],
    ...overrides,
  }
}

const button = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  useAuthStore().permissions = ['visits.open', 'visits.update', 'departments.view', 'tags.assign', 'tags.scan']
})

describe('AdmitPatientPanel', () => {
  it('needs a ward and bed for an admission', async () => {
    const wrapper = mount(AdmitPatientPanel, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    expect(visitsApi.openVisit).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Enter the ward and bed for an admission.')
  })

  it('opens an inpatient visit, then asks for a card', async () => {
    visitsApi.openVisit.mockResolvedValue(visit())
    const wrapper = mount(AdmitPatientPanel, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    await wrapper.find('#admit-dept').setValue('maternity')
    await wrapper.find('#admit-location').setValue('Maternity Ward, Bed 4')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(visitsApi.openVisit).toHaveBeenCalledWith({
      patient_id: '01pat', type: 'inpatient', department: 'maternity', practitioner: undefined, location: 'Maternity Ward, Bed 4', notes: undefined,
    })
    expect(wrapper.text()).toContain('Visit V-000050 is open (Admitted).')
    expect(wrapper.text()).toContain('Link a pass card')
    expect(wrapper.emitted('admitted')).toHaveLength(1)
  })

  it('offers to turn an existing outpatient visit into the admission instead of a duplicate', async () => {
    visitsApi.openVisit.mockResolvedValue(visit({ visit_no: 'V-000042', type: 'outpatient', location: null, active_tags: [{ id: 't1', code: 'GNH-TAG-000016', has_rfid: false }] }))
    visitsApi.updateVisit.mockResolvedValue(visit({ visit_no: 'V-000042', active_tags: [{ id: 't1', code: 'GNH-TAG-000016', has_rfid: false }] }))
    const wrapper = mount(AdmitPatientPanel, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    await wrapper.find('#admit-location').setValue('Ward 3, Bed 12')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('already has an active visit (V-000042, Outpatient)')
    expect(wrapper.emitted('admitted')).toBeUndefined()
    expect(button(wrapper, 'Change it to this visit type')).toBeDefined()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(visitsApi.updateVisit).toHaveBeenCalledWith('01visit', { type: 'inpatient', location: 'Ward 3, Bed 12' })
    expect(wrapper.text()).toContain('Card GNH-TAG-000016 is linked to this visit.')
  })

  it('lets an emergency visit open without a location', async () => {
    visitsApi.openVisit.mockResolvedValue(visit({ type: 'emergency', location: null }))
    const wrapper = mount(AdmitPatientPanel, { props: { patientId: '01pat', patientName: 'Demo Patient' } })
    await flushPromises()
    await wrapper.find('#admit-type').setValue('emergency')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(visitsApi.openVisit).toHaveBeenCalledWith(expect.objectContaining({ type: 'emergency', location: undefined }))
  })
})
