import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import {
  emptyDepartmentForm,
  emptyExceptionForm,
  emptyFeeForm,
  emptyWindowForm,
  validateDepartment,
  validateException,
  validateFee,
  validateWindow,
} from '@/domain/clinicSetup'
import { useAuthStore } from '@/stores/auth'
import ClinicSetupView from '../ClinicSetupView.vue'
import DepartmentsPanel from '../DepartmentsPanel.vue'
import ExceptionsPanel from '../ExceptionsPanel.vue'
import FeesPanel from '../FeesPanel.vue'
import PractitionersPanel from '../PractitionersPanel.vue'
import WeeklySchedulePanel from '../WeeklySchedulePanel.vue'

vi.mock('@/api/departments', () => ({
  listDepartments: vi.fn<typeof import('@/api/departments').listDepartments>(),
  createDepartment: vi.fn<typeof import('@/api/departments').createDepartment>(),
  updateDepartment: vi.fn<typeof import('@/api/departments').updateDepartment>(),
  deleteDepartment: vi.fn<typeof import('@/api/departments').deleteDepartment>(),
}))
vi.mock('@/api/scheduling', () => ({
  listPractitioners: vi.fn<typeof import('@/api/scheduling').listPractitioners>(async () => []),
  createPractitioner: vi.fn<typeof import('@/api/scheduling').createPractitioner>(),
  listSchedules: vi.fn<typeof import('@/api/scheduling').listSchedules>(),
  createSchedule: vi.fn<typeof import('@/api/scheduling').createSchedule>(),
  updateSchedule: vi.fn<typeof import('@/api/scheduling').updateSchedule>(),
  deleteSchedule: vi.fn<typeof import('@/api/scheduling').deleteSchedule>(),
  listExceptions: vi.fn<typeof import('@/api/scheduling').listExceptions>(async () => []),
  createException: vi.fn<typeof import('@/api/scheduling').createException>(),
  deleteException: vi.fn<typeof import('@/api/scheduling').deleteException>(),
}))
vi.mock('@/api/fees', () => ({
  listFeeRules: vi.fn<typeof import('@/api/fees').listFeeRules>(async () => []),
  createFeeRule: vi.fn<typeof import('@/api/fees').createFeeRule>(),
  updateFeeRule: vi.fn<typeof import('@/api/fees').updateFeeRule>(),
  deleteFeeRule: vi.fn<typeof import('@/api/fees').deleteFeeRule>(),
}))
vi.mock('@/api/users', () => ({
  listUsers: vi.fn<typeof import('@/api/users').listUsers>(),
}))
vi.mock('@/i18n/format', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/i18n/format')>()),
  hospitalToday: () => '2099-01-05',
}))

const deptApi = vi.mocked(await import('@/api/departments'))
const schedApi = vi.mocked(await import('@/api/scheduling'))
const feeApi = vi.mocked(await import('@/api/fees'))
const usersApi = vi.mocked(await import('@/api/users'))

// Fictional setup data only.
const dental = { slug: 'dental', name: 'Dental Clinic', description: null, is_active: true, is_public: true, default_slot_minutes: 30, sort_order: 1, practitioners_count: 0 }

const button = (wrapper: VueWrapper, text: string) => wrapper.findAll('button').find((b) => b.text() === text)

function withRouter() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin/clinics', name: 'admin-clinics', component: ClinicSetupView },
      { path: '/admin/clinics/doctors/:id', name: 'admin-practitioner', component: { template: '<div />' } },
    ],
  })
  return router
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  useAuthStore().permissions = ['departments.view', 'departments.manage', 'schedules.view', 'schedules.manage', 'billing.view', 'settings.manage_payments']
  deptApi.listDepartments.mockResolvedValue([dental])
})

describe('clinic setup forms', () => {
  it('validates departments, hours, leave and prices', () => {
    expect(validateDepartment({ ...emptyDepartmentForm(), name: '', slug: 'Bad Slug', default_slot_minutes: '2' }, true)).toEqual({
      name: 'required', slug: 'slug', default_slot_minutes: 'slotMinutes',
    })
    expect(validateWindow({ ...emptyWindowForm(), start_time: '13:00', end_time: '08:00', capacity_per_slot: '0' })).toEqual({
      end_time: 'endAfterStart', capacity_per_slot: 'capacity',
    })
    expect(validateException({ ...emptyExceptionForm('2099-01-05'), date: '2099-01-01' }, '2099-01-05')).toEqual({ date: 'past' })
    expect(validateException({ ...emptyExceptionForm('2099-01-05'), type: 'extra_hours' }, '2099-01-05')).toEqual({ start_time: 'time', end_time: 'time' })
    expect(validateFee({ ...emptyFeeForm(), label: 'Dental', amount: '1500.555' })).toEqual({ amount: 'amount' })
    expect(validateFee({ ...emptyFeeForm(), label: 'Dental', amount: '0' })).toEqual({})
  })
})

describe('ClinicSetupView', () => {
  it('only shows tabs the user may open', async () => {
    useAuthStore().permissions = ['billing.view']
    const router = withRouter()
    await router.push('/admin/clinics')
    const wrapper = mount(ClinicSetupView, { global: { plugins: [router] } })
    await flushPromises()
    expect(wrapper.findAll('[role="tab"]').map((t) => t.text())).toEqual(['Appointment prices'])
  })
})

describe('DepartmentsPanel', () => {
  it('adds a department', async () => {
    deptApi.createDepartment.mockResolvedValue({ ...dental, slug: 'physio', name: 'Physiotherapy' })
    const wrapper = mount(DepartmentsPanel)
    await flushPromises()
    await button(wrapper, 'Add a department')!.trigger('click')
    await wrapper.find('#dept-name').setValue('Physiotherapy')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(deptApi.createDepartment).toHaveBeenCalledWith(expect.objectContaining({ name: 'Physiotherapy', default_slot_minutes: 30, is_public: true }))
    expect(wrapper.text()).toContain('Physiotherapy added.')
  })

  it('explains why a department with doctors cannot be deleted', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    deptApi.deleteDepartment.mockRejectedValue(new ApiError('validation', 422))
    const wrapper = mount(DepartmentsPanel)
    await flushPromises()
    await button(wrapper, 'Delete')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('This department has doctors. Deactivate it instead.')
  })
})

describe('PractitionersPanel', () => {
  it('creates a profile for a staff account and opens it', async () => {
    vi.useFakeTimers()
    usersApi.listUsers.mockResolvedValue({ data: [{ id: '01user', name: 'Asha Kaur', email: 'asha@example.test' }] as never, meta: {} })
    schedApi.createPractitioner.mockResolvedValue({ id: '01doc' } as never)
    const router = withRouter()
    await router.push('/admin/clinics')
    const wrapper = mount(PractitionersPanel, { global: { plugins: [router] } })
    await flushPromises()
    await button(wrapper, 'Add a doctor')!.trigger('click')
    await wrapper.find('#doc-user').setValue('asha')
    await vi.advanceTimersByTimeAsync(350)
    await flushPromises()
    await button(wrapper, 'Asha Kaur · asha@example.test')!.trigger('click')
    await wrapper.find('#doc-dept').setValue('dental')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(schedApi.createPractitioner).toHaveBeenCalledWith(expect.objectContaining({ user_id: '01user', department: 'dental', title: 'Dr.', accepts_online_booking: true }))
    expect(router.currentRoute.value.fullPath).toBe('/admin/clinics/doctors/01doc')
    vi.useRealTimers()
  })
})

describe('WeeklySchedulePanel', () => {
  it('adds hours and shows the overlap refusal on the field', async () => {
    schedApi.listSchedules.mockResolvedValue([
      { id: 'w1', day_of_week: 1, day_name: 'Monday', start_time: '08:00', end_time: '13:00', slot_minutes: 30, capacity_per_slot: 1, effective_from: null, effective_until: null, is_active: true },
    ])
    schedApi.createSchedule.mockRejectedValue(new ApiError('validation', 422, null, { start_time: ['This overlaps another working window on the same day.'] }))
    const wrapper = mount(WeeklySchedulePanel, { props: { practitionerId: '01doc', canManage: true } })
    await flushPromises()
    expect(wrapper.text()).toContain('08:00–13:00')
    await wrapper.findAll('button').filter((b) => b.text() === 'Add hours')[0]!.trigger('click')
    await wrapper.find('#win-start').setValue('10:00')
    await wrapper.find('#win-end').setValue('12:00')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(schedApi.createSchedule).toHaveBeenCalledWith('01doc', expect.objectContaining({ day_of_week: 1, start_time: '10:00', end_time: '12:00', capacity_per_slot: 1 }))
    expect(wrapper.text()).toContain('This overlaps another working window on the same day.')
  })
})

describe('ExceptionsPanel', () => {
  it('adds a hospital-wide closure without a doctor', async () => {
    schedApi.createException.mockResolvedValue([{ id: 'e1' } as never])
    const wrapper = mount(ExceptionsPanel, { props: { canManage: true } })
    await flushPromises()
    await button(wrapper, 'Add a closure')!.trigger('click')
    await wrapper.find('#exc-date').setValue('2099-12-12')
    await wrapper.find('#exc-reason').setValue('Jamhuri Day')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(schedApi.createException).toHaveBeenCalledWith({ date: '2099-12-12', type: 'unavailable', reason: 'Jamhuri Day' })
    expect(wrapper.text()).toContain('1 day(s) added.')
  })

  it('adds an extra clinic for a doctor with times', async () => {
    schedApi.createException.mockResolvedValue([{ id: 'e2' } as never])
    const wrapper = mount(ExceptionsPanel, { props: { practitionerId: '01doc', canManage: true } })
    await flushPromises()
    await button(wrapper, 'Add leave or an extra clinic')!.trigger('click')
    await wrapper.find('#exc-type').setValue('extra_hours')
    await wrapper.find('#exc-start').setValue('09:00')
    await wrapper.find('#exc-end').setValue('12:00')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(schedApi.createException).toHaveBeenCalledWith({ practitioner_id: '01doc', date: '2099-01-05', type: 'extra_hours', start_time: '09:00', end_time: '12:00' })
  })
})

describe('FeesPanel', () => {
  it('creates a clinic price and shows a duplicate refusal on the amount', async () => {
    feeApi.createFeeRule.mockRejectedValue(new ApiError('validation', 422, null, { amount: ['An active price already exists for this combination. Edit that rule instead.'] }))
    const wrapper = mount(FeesPanel)
    await flushPromises()
    await button(wrapper, 'Add a price')!.trigger('click')
    await wrapper.find('#fee-label').setValue('Dental consultation')
    await wrapper.find('#fee-amount').setValue('1500')
    await wrapper.find('#fee-dept').setValue('dental')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(feeApi.createFeeRule).toHaveBeenCalledWith({ label: 'Dental consultation', department: 'dental', practitioner: null, visit_type: null, amount: 1500, is_active: true })
    expect(wrapper.text()).toContain('An active price already exists for this combination.')
  })

  it('is read-only without settings.manage_payments', async () => {
    useAuthStore().permissions = ['billing.view']
    feeApi.listFeeRules.mockResolvedValue([
      { id: 'f1', label: 'Dental consultation', department: { slug: 'dental', name: 'Dental Clinic' }, practitioner: null, visit_type: 'follow_up', amount: 800, is_active: true, specificity: 3, updated_at: null },
    ])
    const wrapper = mount(FeesPanel)
    await flushPromises()
    expect(wrapper.text()).toContain('Dental Clinic · Follow-up')
    expect(button(wrapper, 'Add a price')).toBeUndefined()
    expect(button(wrapper, 'Edit')).toBeUndefined()
  })
})
