import { afterEach, describe, expect, it, vi } from 'vitest'
import { changePassword, logoutAll } from '@/api/auth'
import {
  emptyPasswordChangeForm,
  isPasswordFormDirty,
  passwordServerErrors,
  validatePasswordChange,
} from '../passwordRules'

const valid = { current_password: 'oldpass1', password: 'newpass12', password_confirmation: 'newpass12' }

describe('validatePasswordChange', () => {
  it('accepts a valid change', () => {
    expect(validatePasswordChange(valid)).toEqual({})
  })

  it('requires the current and new password', () => {
    expect(validatePasswordChange(emptyPasswordChangeForm())).toEqual({
      current_password: 'account.validation.currentRequired',
      password: 'account.validation.newRequired',
    })
  })

  it('checks length, letters and numbers, and reuse', () => {
    expect(validatePasswordChange({ ...valid, password: 'a1', password_confirmation: 'a1' }).password).toBe(
      'account.validation.tooShort',
    )
    expect(validatePasswordChange({ ...valid, password: 'abcdefgh', password_confirmation: 'abcdefgh' }).password).toBe(
      'account.validation.lettersAndNumbers',
    )
    expect(validatePasswordChange({ ...valid, password: '12345678', password_confirmation: '12345678' }).password).toBe(
      'account.validation.lettersAndNumbers',
    )
    expect(validatePasswordChange({ ...valid, password: 'oldpass1', password_confirmation: 'oldpass1' }).password).toBe(
      'account.validation.sameAsCurrent',
    )
  })

  it('requires a matching confirmation', () => {
    expect(validatePasswordChange({ ...valid, password_confirmation: 'other' }).password_confirmation).toBe(
      'account.validation.mismatch',
    )
  })
})

describe('helpers', () => {
  it('maps server field errors', () => {
    expect(
      passwordServerErrors({ current_password: ['The password is incorrect.'], other: ['x'] }),
    ).toEqual({ current_password: 'The password is incorrect.' })
  })

  it('detects typed values', () => {
    expect(isPasswordFormDirty(emptyPasswordChangeForm())).toBe(false)
    expect(isPasswordFormDirty({ ...emptyPasswordChangeForm(), password: 'x' })).toBe(true)
  })
})

describe('account api', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stub() {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data: null, meta: {}, errors: null })),
    )
    vi.stubGlobal('fetch', fn)
    return fn
  }

  it('posts the password change', async () => {
    const fn = stub()
    await changePassword('oldpass1', 'newpass12', 'newpass12')
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/v1/auth/change-password')
    expect(init.body).toBe('{"current_password":"oldpass1","password":"newpass12","password_confirmation":"newpass12"}')
  })

  it('posts logout-all', async () => {
    const fn = stub()
    await logoutAll()
    expect(fn.mock.calls[0]?.[0]).toBe('/api/v1/auth/logout-all')
  })
})
