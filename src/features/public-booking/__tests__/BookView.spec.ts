import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import BookView from '../BookView.vue'
import { config, session } from './fixtures'

vi.mock('@/api/publicBooking', () => ({
  getBookingConfig: vi.fn<typeof import('@/api/publicBooking').getBookingConfig>(),
  listPublicDepartments: vi.fn<typeof import('@/api/publicBooking').listPublicDepartments>(),
  listPublicPractitioners: vi.fn<typeof import('@/api/publicBooking').listPublicPractitioners>(),
  getPublicAvailability: vi.fn<typeof import('@/api/publicBooking').getPublicAvailability>(),
  getFeeQuote: vi.fn<typeof import('@/api/publicBooking').getFeeQuote>(),
  createBooking: vi.fn<typeof import('@/api/publicBooking').createBooking>(),
  getPaymentStatus: vi.fn<typeof import('@/api/publicBooking').getPaymentStatus>(),
  payBooking: vi.fn<typeof import('@/api/publicBooking').payBooking>(),
}))

const api = vi.mocked(await import('@/api/publicBooking'))

const SLOT = '2099-01-05T09:00:00+03:00'

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  api.getBookingConfig.mockResolvedValue(config())
  api.listPublicDepartments.mockResolvedValue([{ slug: 'dental', name: 'Dental Clinic', description: 'Check-ups' }])
  api.listPublicPractitioners.mockResolvedValue([
    { id: '01doc', name: 'Dr. Demo', title: 'Dr.', specialty: 'Dentistry', bio: null },
  ])
  api.getPublicAvailability.mockResolvedValue({
    timezone: 'Africa/Nairobi',
    days: [{ date: '2099-01-05', slots: [{ start: SLOT, end: '2099-01-05T09:30:00+03:00', remaining: 1 }] }],
  })
  api.getFeeQuote.mockResolvedValue({ required: false, amount: 0, currency: 'KES', label: 'Free' })
})

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/book', name: 'public-book', component: BookView },
      { path: '/my-booking', name: 'public-manage', component: { template: '<div />' } },
    ],
  })
  await router.push('/book')
  const wrapper = mount(BookView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

async function next(wrapper: VueWrapper) {
  await wrapper.find('form.wizard').trigger('submit')
  await flushPromises()
}

async function fillToReview(wrapper: VueWrapper, doctor = '') {
  await wrapper.find('#pb-department').setValue('dental')
  await flushPromises()
  if (doctor) await wrapper.find('#pb-practitioner').setValue(doctor)
  await next(wrapper)
  await wrapper.find('.slot').trigger('click')
  await next(wrapper)
  await wrapper.find('#pb-first_name').setValue('Demo')
  await wrapper.find('#pb-last_name').setValue('Patient')
  await wrapper.find('#pb-date_of_birth').setValue('1990-04-12')
  await wrapper.find('#pb-phone').setValue('0712000001')
  await wrapper.find('.consent input').setValue(true)
  await next(wrapper)
}

describe('BookView', () => {
  it('shows the closed message when the hospital turned online booking off', async () => {
    api.getBookingConfig.mockResolvedValue(config({ booking: { enabled: false } }))
    const wrapper = await render()
    expect(wrapper.text()).toContain('Online booking is unavailable')
    expect(wrapper.text()).toContain('Please call +254 700 000 000')
    expect(wrapper.find('form.wizard').exists()).toBe(false)
  })

  it('shows the closed message on a 503 from the departments list', async () => {
    api.listPublicDepartments.mockRejectedValue(new ApiError('server', 503))
    const wrapper = await render()
    expect(wrapper.text()).toContain('Online booking is unavailable')
  })

  it('says so when no clinic takes online bookings', async () => {
    api.listPublicDepartments.mockResolvedValue([])
    const wrapper = await render()
    expect(wrapper.text()).toContain('No clinics are taking online bookings')
  })

  it('needs a clinic, then a time, then valid details before moving on', async () => {
    const wrapper = await render()
    await next(wrapper)
    expect(wrapper.text()).toContain('Please choose a clinic.')

    await wrapper.find('#pb-department').setValue('dental')
    await flushPromises()
    await next(wrapper)
    expect(wrapper.text()).toContain('Choose a date and time')
    await next(wrapper)
    expect(wrapper.text()).toContain('Please choose a time.')

    await wrapper.find('.slot').trigger('click')
    await next(wrapper)
    await next(wrapper)
    expect(wrapper.text()).toContain('Please correct the highlighted fields.')
    expect(wrapper.text()).toContain('Please tick the box to agree before booking.')
  })

  it('books "any doctor" without a practitioner, with an empty honeypot, and shows the reference', async () => {
    api.createBooking.mockResolvedValue(session())
    const wrapper = await render()
    await fillToReview(wrapper)
    expect(wrapper.text()).toContain('Check your booking')
    expect(wrapper.text()).toContain('Any available doctor')
    await next(wrapper)

    expect(api.createBooking).toHaveBeenCalledOnce()
    const sent = api.createBooking.mock.calls[0]![0]
    expect(sent).toMatchObject({
      first_name: 'Demo',
      last_name: 'Patient',
      date_of_birth: '1990-04-12',
      phone: '0712000001',
      department: 'dental',
      start_at: SLOT,
      visit_type: 'new',
      consent: true,
      website: '',
    })
    expect(sent.practitioner).toBeUndefined()
    expect(wrapper.find('[data-test="reference"]').text()).toBe('APT-TEST01')
    expect(wrapper.text()).toContain('Write down this reference')
  })

  it('sends the chosen doctor', async () => {
    api.createBooking.mockResolvedValue(session())
    const wrapper = await render()
    await fillToReview(wrapper, '01doc')
    await next(wrapper)
    expect(api.createBooking.mock.calls[0]![0].practitioner).toBe('01doc')
  })

  it('goes back to the time step and reloads slots when the slot was taken (409)', async () => {
    api.createBooking.mockRejectedValue(
      new ApiError('conflict', 409, null, {}, 'This time slot is no longer available. Please choose another time.'),
    )
    const wrapper = await render()
    await fillToReview(wrapper)
    const loadsBefore = api.getPublicAvailability.mock.calls.length
    await next(wrapper)
    expect(wrapper.text()).toContain('Choose a date and time')
    expect(wrapper.text()).toContain('This time slot is no longer available.')
    expect(api.getPublicAvailability.mock.calls.length).toBeGreaterThan(loadsBefore)
  })

  it('shows server field errors on the details step (422)', async () => {
    api.createBooking.mockRejectedValue(
      new ApiError('validation', 422, null, { phone: ['The phone must be a valid Kenyan mobile number, e.g. 0712345678.'] }),
    )
    const wrapper = await render()
    await fillToReview(wrapper)
    await next(wrapper)
    expect(wrapper.text()).toContain('Who is the appointment for?')
    expect(wrapper.text()).toContain('The phone must be a valid Kenyan mobile number')
  })

  it('shows a business-rule refusal on the review step', async () => {
    api.createBooking.mockRejectedValue(
      new ApiError('validation', 422, null, {}, 'You already have 3 upcoming appointments.'),
    )
    const wrapper = await render()
    await fillToReview(wrapper)
    await next(wrapper)
    expect(wrapper.text()).toContain('Check your booking')
    expect(wrapper.text()).toContain('You already have 3 upcoming appointments.')
  })

  it('shows the fee when fees are on', async () => {
    api.getBookingConfig.mockResolvedValue(config({ payments: { fees_enabled: true, mpesa_enabled: true } }))
    api.getFeeQuote.mockResolvedValue({ required: true, amount: 1500, currency: 'KES', label: 'Dental consultation' })
    const wrapper = await render()
    await wrapper.find('#pb-department').setValue('dental')
    await flushPromises()
    await next(wrapper)
    expect(api.getFeeQuote).toHaveBeenCalledWith('dental', undefined, 'new')
    expect(wrapper.text()).toMatch(/Consultation fee: .*1,500/)
  })
})
