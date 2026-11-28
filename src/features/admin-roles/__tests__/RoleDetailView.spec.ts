import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { Role } from '@/api/roles'
import { useAuthStore } from '@/stores/auth'
import RoleDetailView from '../RoleDetailView.vue'

vi.mock('@/api/roles', () => ({
  getRole: vi.fn<typeof import('@/api/roles').getRole>(),
  getRoleMatrix: vi.fn<typeof import('@/api/roles').getRoleMatrix>(async () => ({
    modules: { patients: ['view', 'create'], medical_records: ['view', 'create'] },
    roles: [],
  })),
  updateRolePermissions: vi.fn<typeof import('@/api/roles').updateRolePermissions>(),
}))

const rolesApi = await import('@/api/roles')

function role(overrides: Partial<Role> = {}): Role {
  return {
    name: 'nurse',
    label: 'Nurse',
    description: null,
    is_system: true,
    users_count: 3,
    permissions: ['patients.view'],
    ...overrides,
  }
}

async function render(target: Role) {
  vi.mocked(rolesApi.getRole).mockResolvedValue(target)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'admin-roles', component: { template: '<div />' } },
      { path: '/r/:name', name: 'admin-role', component: RoleDetailView },
    ],
  })
  const wrapper = mount(RoleDetailView, { props: { name: target.name }, global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

function checkbox(wrapper: Awaited<ReturnType<typeof render>>, permission: string) {
  return wrapper.find(`input[value="${permission}"]`)
}

function button(wrapper: Awaited<ReturnType<typeof render>>, text: string) {
  return wrapper.findAll('button').find((b) => b.text() === text)
}

describe('RoleDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(rolesApi.updateRolePermissions).mockReset()
    const auth = useAuthStore()
    auth.roles = ['hospital_admin']
    // Holds patients.* and medical_records.view, but not medical_records.create.
    auth.permissions = ['roles.view', 'roles.update', 'patients.view', 'patients.create', 'medical_records.view']
  })

  it('reviews then saves a change, showing what is added', async () => {
    vi.mocked(rolesApi.updateRolePermissions).mockResolvedValue(role({ permissions: ['patients.create', 'patients.view'] }))
    const wrapper = await render(role())
    expect(wrapper.text()).toContain('system role')

    await checkbox(wrapper, 'patients.create').setValue(true)
    await wrapper.find('form').trigger('submit')
    expect(rolesApi.updateRolePermissions).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Adding')
    expect(wrapper.text()).toContain('Patients: Create')

    await button(wrapper, 'Save permissions')!.trigger('click')
    await flushPromises()
    expect(rolesApi.updateRolePermissions).toHaveBeenCalledWith('nurse', ['patients.view', 'patients.create'])
    expect(wrapper.text()).toContain('Role permissions updated.')
  })

  it('cannot add a permission the editor does not hold', async () => {
    const wrapper = await render(role())
    expect(checkbox(wrapper, 'medical_records.create').attributes('disabled')).toBeDefined()
  })

  it('blocks saving while the role keeps a permission the editor does not hold, until it is removed', async () => {
    const wrapper = await render(role({ permissions: ['patients.view', 'medical_records.create'] }))
    await checkbox(wrapper, 'patients.create').setValue(true)
    expect(wrapper.text()).toContain("You can't save while the role has permissions you don't hold")
    expect(button(wrapper, 'Review changes')!.attributes('disabled')).toBeDefined()

    // Removing it is allowed, and unblocks the save.
    expect(checkbox(wrapper, 'medical_records.create').attributes('disabled')).toBeUndefined()
    await checkbox(wrapper, 'medical_records.create').setValue(false)
    expect(button(wrapper, 'Review changes')!.attributes('disabled')).toBeUndefined()
  })

  it('makes the super_admin role read-only for non-super admins', async () => {
    const wrapper = await render(role({ name: 'super_admin', label: 'Super Administrator' }))
    expect(wrapper.text()).toContain('Only a super administrator can change')
    expect(button(wrapper, 'Review changes')).toBeUndefined()
    expect(checkbox(wrapper, 'patients.view').attributes('disabled')).toBeDefined()
  })
})
