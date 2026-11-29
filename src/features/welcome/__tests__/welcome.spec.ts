import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { messages } from '@/i18n'
import WelcomeView from '../WelcomeView.vue'
import { missingStaffRoles, parseStaffRole, STAFF_ROLES } from '../roleCatalog'

describe('role catalog', () => {
  it('offers every agreed staff role once, and never patient', () => {
    expect(missingStaffRoles()).toEqual([])
    expect(new Set(STAFF_ROLES.map((r) => r.key)).size).toBe(STAFF_ROLES.length)
    expect(STAFF_ROLES.some((r) => (r.key as string) === 'patient')).toBe(false)
  })

  it('has a description for every role in both languages', () => {
    for (const lang of Object.values(messages)) {
      for (const role of STAFF_ROLES) expect(lang.roleInfo[role.key]).toBeTruthy()
    }
  })

  it('only accepts known staff roles from the URL', () => {
    expect(parseStaffRole('nurse')).toBe('nurse')
    expect(parseStaffRole('patient')).toBeNull()
    expect(parseStaffRole('voice_agent')).toBeNull()
    expect(parseStaffRole('<script>')).toBeNull()
    expect(parseStaffRole(['nurse'])).toBeNull()
    expect(parseStaffRole(undefined)).toBeNull()
  })
})

describe('WelcomeView', () => {
  it('shows a sign-in tile per staff role, linking to login with that role', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'welcome', component: WelcomeView },
        { path: '/login', name: 'login', component: { template: '<div />' } },
        { path: '/book', name: 'public-book', component: { template: '<div />' } },
      ],
    })
    await router.push('/')
    const wrapper = mount(WelcomeView, { global: { plugins: [router] } })
    const tiles = wrapper.findAll('a.tile')
    expect(tiles).toHaveLength(STAFF_ROLES.length)
    expect(tiles.map((a) => a.attributes('href'))).toContain('/login?role=nurse')
    expect(wrapper.text()).toContain('Nurse')
    expect(wrapper.text()).toContain('Patients: book online')
    expect(wrapper.find('a.book-online').attributes('href')).toBe('/book')
    // Side panel: about text, and a decorative pulse hidden from screen readers.
    expect(wrapper.find('aside').attributes('aria-label')).toBe('About the system')
    expect(wrapper.text()).toContain('Right patient, right record')
    expect(wrapper.find('.pulse').attributes('aria-hidden')).toBe('true')
  })
})
