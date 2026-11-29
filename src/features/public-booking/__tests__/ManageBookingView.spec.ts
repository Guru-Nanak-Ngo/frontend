import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { usePublicBookingStore } from '@/stores/publicBooking'
import ManageBookingView from '../ManageBookingView.vue'
import { appointment, session } from './fixtures'

vi.mock('@/api/publicBooking', () => ({
  lookupBooking: vi.fn<typeof import('@/api/publicBooking').lookupBooking>(),
  getBooking: vi.fn<typeof import('@/api/publicBooking').getBooking>(),
  cancelBooking: vi.fn<typeof import('@/api/publicBooking').cancelBooking>(),
  rescheduleBooking: vi.fn<typeof import('@/api/publicBooking').rescheduleBooking>(),
  listPublicDepartments: vi.fn<typeof import('@/api/publicBooking').listPublicDepartments>(),
  getPublicAvailability: vi.fn<typeof import('@/api/publicBooking').getPublicAvailability>(),
  getPaymentStatus: vi.fn<typeof import('@/api/publicBooking').getPaymentStatus>(),
  payBooking: vi.fn<typeof import('@/api/publicBooking').payBooking>(),
}))

const api = vi.mocked(await import('@/api/publicBooking'))
const NEW_SLOT = '2099-01-06T10:00:00+03:00'

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  api.listPublicDepartments.mockResolvedValue([{ slug: 'dental', name: 'Dental Clinic', description: null }])
  api.getPublicAvailability.mockResolvedValue({
    timezone: 'Africa/Nairobi',
    days: [{ date: '2099-01-06', slots: [{ start: NEW_SLOT, end: '2099-01-06T10:30:00+03:00', remaining: 1 }] }],
  })
})

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/my-booking', name: 'public-manage', component: ManageBookingView },
      { path: '/book', name: 'public-book', component: { template: '<div />' } },
    ],
  })
  await router.push('/my-booking')
  const wrapper = mount(ManageBookingView, { global: { plugins: [router] } })
  await flushPromises()
  return { wrapper, router }
}

async function lookUp(wrapper: VueWrapper) {
  await wrapper.find('#pb-ref').setValue('apt test01')
  await wrapper.find('#pb-phone').setValue('0712000001')
  await wrapper.find('form.lookup').trigger('submit')
  await flushPromises()
}

function buttonWithText(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('button').find((b) => b.text() === text)
}

describe('ManageBookingView', () => {
  it('validates the lookup form before calling the API', async () => {
    const { wrapper } = await render()
    await wrapper.find('#pb-phone').setValue('123')
    await wrapper.find('form.lookup').trigger('submit')
    expect(api.lookupBooking).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('This field is required.')
    expect(wrapper.text()).toContain('Enter a Kenyan mobile number')
  })

  it('shows one message for a wrong reference or phone (404)', async () => {
    api.lookupBooking.mockRejectedValue(new ApiError('not_found', 404))
    const { wrapper } = await render()
    await lookUp(wrapper)
    expect(wrapper.text()).toContain('We could not find a booking with those details.')
  })

  it('shows the booking after lookup, clears the typed phone, and keeps the URL clean', async () => {
    api.lookupBooking.mockResolvedValue(session())
    const { wrapper, router } = await render()
    await lookUp(wrapper)
    expect(api.lookupBooking).toHaveBeenCalledWith('apt test01', '0712000001')
    expect(wrapper.text()).toContain('APT-TEST01')
    expect(wrapper.text()).toContain("Request received. We'll confirm shortly.")
    expect(router.currentRoute.value.fullPath).toBe('/my-booking')
    expect(wrapper.find('#pb-phone').exists()).toBe(false)
  })

  it('only offers cancel and reschedule when the API allows them', async () => {
    api.lookupBooking.mockResolvedValue(session({ can_cancel: false, can_reschedule: false }))
    const { wrapper } = await render()
    await lookUp(wrapper)
    expect(buttonWithText(wrapper, 'Cancel appointment')).toBeUndefined()
    expect(buttonWithText(wrapper, 'Change date or time')).toBeUndefined()
  })

  it('cancels after confirmation, with the optional reason', async () => {
    api.lookupBooking.mockResolvedValue(session())
    api.cancelBooking.mockResolvedValue(appointment({ status: { value: 'cancelled', label: 'Cancelled' }, can_cancel: false }))
    const { wrapper } = await render()
    await lookUp(wrapper)
    await buttonWithText(wrapper, 'Cancel appointment')!.trigger('click')
    expect(api.cancelBooking).not.toHaveBeenCalled()
    await wrapper.find('#pb-cancel-reason').setValue('Feeling better')
    await buttonWithText(wrapper, 'Yes, cancel it')!.trigger('click')
    await flushPromises()
    expect(api.cancelBooking).toHaveBeenCalledWith('APT-TEST01', 'tok-test', 'Feeling better')
    expect(wrapper.text()).toContain('Your appointment has been cancelled.')
  })

  it('shows the server rule when cancelling is no longer allowed (422)', async () => {
    api.lookupBooking.mockResolvedValue(session())
    api.cancelBooking.mockRejectedValue(
      new ApiError('validation', 422, null, {}, 'Appointments cannot be cancelled online less than 2 hours before the start time.'),
    )
    const { wrapper } = await render()
    await lookUp(wrapper)
    await buttonWithText(wrapper, 'Cancel appointment')!.trigger('click')
    await buttonWithText(wrapper, 'Yes, cancel it')!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('cannot be cancelled online less than 2 hours')
  })

  it('reschedules to a new slot in the same clinic', async () => {
    api.lookupBooking.mockResolvedValue(session())
    api.rescheduleBooking.mockResolvedValue(appointment({ start_at: NEW_SLOT }))
    const { wrapper } = await render()
    await lookUp(wrapper)
    await buttonWithText(wrapper, 'Change date or time')!.trigger('click')
    await flushPromises()
    expect(api.getPublicAvailability).toHaveBeenCalledWith(expect.objectContaining({ department: 'dental' }), expect.any(AbortSignal))
    await wrapper.find('.slot').trigger('click')
    await buttonWithText(wrapper, 'Confirm new time')!.trigger('click')
    await flushPromises()
    expect(api.rescheduleBooking).toHaveBeenCalledWith('APT-TEST01', 'tok-test', NEW_SLOT)
    expect(wrapper.text()).toContain('Your appointment has been moved to the new time.')
  })

  it('clears the session and asks to look up again when the token expired (401)', async () => {
    api.lookupBooking.mockResolvedValue(session())
    api.getBooking.mockRejectedValue(new ApiError('unauthorized', 401))
    const { wrapper } = await render()
    await lookUp(wrapper)
    await buttonWithText(wrapper, 'Refresh')!.trigger('click')
    await flushPromises()
    expect(usePublicBookingStore().appointment).toBeNull()
    expect(wrapper.text()).toContain('this page timed out')
    expect(wrapper.find('form.lookup').exists()).toBe(true)
  })
})
