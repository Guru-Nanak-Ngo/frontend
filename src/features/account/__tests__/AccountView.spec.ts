import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ApiError } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import AccountView from '../AccountView.vue'

vi.mock('@/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/auth')>()),
  changePassword: vi.fn<typeof import('@/api/auth').changePassword>(),
  logoutAll: vi.fn<typeof import('@/api/auth').logoutAll>(),
}))

const authApi = await import('@/api/auth')

async function render() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'account', component: AccountView },
      { path: '/welcome', name: 'welcome', component: { template: '<div />' } },
    ],
  })
  await router.push('/')
  const wrapper = mount(AccountView, { global: { plugins: [router] } })
  return { wrapper, router }
}

async function fill(wrapper: Awaited<ReturnType<typeof render>>['wrapper'], current: string, next: string, confirm = next) {
  await wrapper.find('#account-current_password').setValue(current)
  await wrapper.find('#account-password').setValue(next)
  await wrapper.find('#account-password_confirmation').setValue(confirm)
  await wrapper.find('form').trigger('submit')
  await flushPromises()
}

describe('AccountView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.mocked(authApi.changePassword).mockReset()
    vi.mocked(authApi.logoutAll).mockReset()
    const auth = useAuthStore()
    auth.token = 'tok'
    // Fictional account only.
    auth.user = {
      id: '01me',
      name: 'Demo Nurse',
      email: 'nurse@gurunanak.test',
      phone: null,
      employee_no: null,
      status: 'active',
      last_login_at: null,
      created_at: null,
      updated_at: null,
    }
    auth.roles = ['nurse']
  })

  it('does not call the server when the form is invalid', async () => {
    const { wrapper } = await render()
    await fill(wrapper, 'oldpass1', 'short')
    expect(authApi.changePassword).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Use at least 8 characters.')
  })

  it('changes the password, confirms, and clears the fields', async () => {
    vi.mocked(authApi.changePassword).mockResolvedValue()
    const { wrapper } = await render()
    await fill(wrapper, 'oldpass1', 'newpass12')
    expect(authApi.changePassword).toHaveBeenCalledWith('oldpass1', 'newpass12', 'newpass12')
    expect(wrapper.text()).toContain('Password changed.')
    expect((wrapper.find('#account-password').element as HTMLInputElement).value).toBe('')
  })

  it('shows a wrong current password next to the field', async () => {
    vi.mocked(authApi.changePassword).mockRejectedValue(
      new ApiError('validation', 422, null, { current_password: ['The password is incorrect.'] }),
    )
    const { wrapper } = await render()
    await fill(wrapper, 'wrongpass1', 'newpass12')
    expect(wrapper.find('#account-current_password-error').text()).toBe('The password is incorrect.')
  })

  it('asks for confirmation, then signs out everywhere and goes to the landing page', async () => {
    vi.mocked(authApi.logoutAll).mockResolvedValue()
    const { wrapper, router } = await render()
    await wrapper.findAll('button').find((b) => b.text() === 'Sign out of all devices')!.trigger('click')
    expect(authApi.logoutAll).not.toHaveBeenCalled()
    await wrapper.findAll('button').find((b) => b.text() === 'Sign out everywhere now')!.trigger('click')
    await flushPromises()
    expect(authApi.logoutAll).toHaveBeenCalledOnce()
    expect(useAuthStore().isAuthenticated).toBe(false)
    expect(router.currentRoute.value.name).toBe('welcome')
  })
})
