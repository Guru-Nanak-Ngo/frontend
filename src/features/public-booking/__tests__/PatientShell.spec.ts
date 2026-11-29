import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type RouteLocationNormalized } from 'vue-router'
import App from '@/App.vue'
import appRouter from '@/router'
import { resolveAccess } from '@/router/guard'
import { config } from './fixtures'

vi.mock('@/api/publicBooking', () => ({
  getBookingConfig: vi.fn<typeof import('@/api/publicBooking').getBookingConfig>(),
}))

const api = vi.mocked(await import('@/api/publicBooking'))

const page = { template: '<p class="page">page</p>' }

async function renderAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/book', name: 'public-book', component: page, meta: { public: true, layout: 'patient' } },
      { path: '/my-booking', name: 'public-manage', component: page, meta: { public: true, layout: 'patient' } },
      { path: '/welcome', name: 'welcome', component: page, meta: { public: true } },
      { path: '/', name: 'home', component: page },
    ],
  })
  await router.push(path)
  const wrapper = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('patient site layout', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    api.getBookingConfig.mockResolvedValue(config())
  })

  it('registers /book and /my-booking as public patient pages, reachable signed out', () => {
    const signedOut = { isAuthenticated: false, isWebUser: false, can: () => false }
    for (const path of ['/book', '/my-booking']) {
      const route = appRouter.resolve(path)
      expect(route.meta).toMatchObject({ public: true, layout: 'patient' })
      expect(resolveAccess(route as unknown as RouteLocationNormalized, signedOut)).toBe(true)
    }
  })

  it('renders the patient shell, not the staff header, with hospital contact details', async () => {
    const wrapper = await renderAt('/book')
    expect(wrapper.find('.patient-header').exists()).toBe(true)
    expect(wrapper.find('.app-header').exists()).toBe(false)
    expect(wrapper.find('.page').exists()).toBe(true)
    expect(wrapper.text()).toContain('Manage my booking')
    expect(wrapper.text()).toContain('Need help? Call +254 700 000 000')
  })

  it('keeps the staff header on staff pages', async () => {
    const wrapper = await renderAt('/welcome')
    expect(wrapper.find('.app-header').exists()).toBe(true)
    expect(wrapper.find('.patient-header').exists()).toBe(false)
  })
})
