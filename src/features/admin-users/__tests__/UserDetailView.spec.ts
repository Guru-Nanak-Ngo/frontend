import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { User } from '@/api/users'
import { useAuthStore } from '@/stores/auth'
import UserDetailView from '../UserDetailView.vue'

vi.mock('@/api/users', () => ({
  getUser: vi.fn<typeof import('@/api/users').getUser>(),
  setUserStatus: vi.fn<typeof import('@/api/users').setUserStatus>(),
  setUserRoles: vi.fn<typeof import('@/api/users').setUserRoles>(),
  deleteUser: vi.fn<typeof import('@/api/users').deleteUser>(),
}))
vi.mock('@/api/roles', () => ({
  listRoles: vi.fn<typeof import('@/api/roles').listRoles>(async () => [
    { name: 'nurse', label: 'Nurse', description: null, is_system: true, permissions: [] },
    { name: 'super_admin', label: 'Super Administrator', description: null, is_system: true, permissions: [] },
  ]),
}))

const usersApi = await import('@/api/users')

// Fictional accounts only.
function user(overrides: Partial<User> = {}): User {
  return {
    id: '01target',
    name: 'Demo Nurse',
    email: 'nurse@gurunanak.test',
    phone: null,
    employee_no: null,
    status: 'active',
    roles: ['nurse'],
    last_login_at: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  }
}

async function render(target: User) {
  vi.mocked(usersApi.getUser).mockResolvedValue(target)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'admin-users', component: { template: '<div />' } },
      { path: '/u/:id', name: 'admin-user', component: UserDetailView },
      { path: '/u/:id/edit', name: 'admin-user-edit', component: { template: '<div />' } },
    ],
  })
  const wrapper = mount(UserDetailView, { props: { id: target.id }, global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('UserDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    const auth = useAuthStore()
    auth.user = user({ id: '01admin', name: 'Demo Admin', roles: ['hospital_admin'] })
    auth.roles = ['hospital_admin']
    auth.permissions = ['users.view', 'users.update', 'users.suspend', 'users.assign_roles', 'users.delete', 'roles.view']
  })

  it('offers status, roles and delete for another staff account, without super_admin', async () => {
    const wrapper = await render(user())
    expect(wrapper.text()).toContain('Suspend account')
    expect(wrapper.text()).toContain('Save roles')
    expect(wrapper.text()).toContain('Delete account')
    const roleBoxes = wrapper.findAll('input[type="checkbox"]').map((el) => el.attributes('value'))
    expect(roleBoxes).toEqual(['nurse'])
  })

  it('hides status, roles and delete on your own account and says why', async () => {
    const wrapper = await render(user({ id: '01admin', roles: ['hospital_admin'] }))
    expect(wrapper.text()).toContain('This is your own account')
    expect(wrapper.text()).not.toContain('Suspend account')
    expect(wrapper.text()).not.toContain('Save roles')
    expect(wrapper.text()).not.toContain('Delete account')
  })

  it('protects a super admin from a hospital admin', async () => {
    const wrapper = await render(user({ roles: ['super_admin'] }))
    expect(wrapper.text()).toContain('Only a super administrator')
    expect(wrapper.text()).not.toContain('Edit details')
    expect(wrapper.text()).not.toContain('Suspend account')
  })

  it('asks for confirmation before suspending, then sends the reason', async () => {
    vi.mocked(usersApi.setUserStatus).mockResolvedValue(user({ status: 'suspended' }))
    const wrapper = await render(user())
    await wrapper.findAll('button').find((b) => b.text() === 'Suspend account')!.trigger('click')
    expect(usersApi.setUserStatus).not.toHaveBeenCalled()
    await wrapper.find('textarea').setValue('Contract ended')
    await wrapper.find('form.confirm').trigger('submit')
    await flushPromises()
    expect(usersApi.setUserStatus).toHaveBeenCalledWith('01target', 'suspended', 'Contract ended')
    expect(wrapper.text()).toContain('Account status updated.')
  })
})
