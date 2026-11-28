import { describe, expect, it } from 'vitest'
import type { Role } from '@/api/roles'
import type { User } from '@/api/users'
import {
  assignableRoles,
  buildCreateBody,
  buildUpdateBody,
  emptyUserForm,
  formFromUser,
  isUserFormDirty,
  manageBlock,
  sameRoles,
  serverFieldErrors,
  validateUserForm,
} from '../userRules'

// Fictional accounts only.
function user(overrides: Partial<User> = {}): User {
  return {
    id: '01target',
    name: 'Demo Nurse',
    email: 'nurse@gurunanak.test',
    phone: null,
    employee_no: 'EMP-0004',
    status: 'active',
    roles: ['nurse'],
    last_login_at: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  }
}

const admin = { id: '01admin', roles: ['hospital_admin'] }
const superAdmin = { id: '01super', roles: ['super_admin'] }

function role(name: string): Role {
  return { name, label: name, description: null, is_system: true, permissions: [] }
}

describe('manageBlock', () => {
  it('blocks changes to your own account', () => {
    expect(manageBlock(admin, user({ id: '01admin' }))).toBe('self')
  })

  it('protects super admins from non-super admins', () => {
    expect(manageBlock(admin, user({ roles: ['super_admin'] }))).toBe('super_admin_protected')
    expect(manageBlock(superAdmin, user({ roles: ['super_admin'] }))).toBeNull()
  })

  it('allows normal targets, including ones without roles loaded', () => {
    expect(manageBlock(admin, user())).toBeNull()
    expect(manageBlock(admin, user({ roles: undefined }))).toBeNull()
  })
})

describe('assignableRoles', () => {
  const roles = [role('super_admin'), role('nurse')]
  it('hides super_admin from non-super admins', () => {
    expect(assignableRoles(admin, roles).map((r) => r.name)).toEqual(['nurse'])
    expect(assignableRoles(superAdmin, roles).map((r) => r.name)).toEqual(['super_admin', 'nurse'])
  })
})

describe('validateUserForm', () => {
  const valid = {
    ...emptyUserForm(),
    name: 'Demo Nurse',
    email: 'nurse@gurunanak.test',
    password: 'secret123',
    password_confirmation: 'secret123',
    roles: ['nurse'],
  }

  it('accepts a valid create form', () => {
    expect(validateUserForm(valid, 'create')).toEqual({})
  })

  it('requires name, email, password and a role on create', () => {
    expect(validateUserForm(emptyUserForm(), 'create')).toEqual({
      name: 'users.validation.nameRequired',
      email: 'users.validation.emailRequired',
      password: 'users.validation.passwordRequired',
      roles: 'users.validation.rolesRequired',
    })
  })

  it('checks email format, password length and confirmation', () => {
    const errors = validateUserForm(
      { ...valid, email: 'not-an-email', password: 'short', password_confirmation: 'other' },
      'create',
    )
    expect(errors.email).toBe('users.validation.emailInvalid')
    expect(errors.password).toBe('users.validation.passwordTooShort')
    expect(errors.password_confirmation).toBe('users.validation.passwordMismatch')
  })

  it('lets edit keep the current password and skips roles', () => {
    expect(validateUserForm({ ...valid, password: '', password_confirmation: '', roles: [] }, 'edit')).toEqual({})
  })

  it('checks length limits', () => {
    const errors = validateUserForm({ ...valid, phone: '1'.repeat(31), employee_no: 'E'.repeat(51) }, 'create')
    expect(errors.phone).toBe('users.validation.phoneTooLong')
    expect(errors.employee_no).toBe('users.validation.employeeNoTooLong')
  })
})

describe('request bodies', () => {
  it('create: trims and leaves out blank optional fields', () => {
    const body = buildCreateBody({
      ...emptyUserForm(),
      name: '  Demo Nurse ',
      email: 'nurse@gurunanak.test ',
      phone: '  ',
      password: 'secret123',
      password_confirmation: 'secret123',
      roles: ['nurse'],
    })
    expect(body).toEqual({
      name: 'Demo Nurse',
      email: 'nurse@gurunanak.test',
      password: 'secret123',
      password_confirmation: 'secret123',
      roles: ['nurse'],
    })
  })

  it('update: sends only changed fields', () => {
    const original = user()
    const form = formFromUser(original)
    expect(buildUpdateBody(original, form)).toEqual({})

    form.name = 'Demo Senior Nurse'
    form.employee_no = ''
    expect(buildUpdateBody(original, form)).toEqual({ name: 'Demo Senior Nurse', employee_no: null })
  })

  it('update: includes the password only when one was typed', () => {
    const original = user()
    const form = { ...formFromUser(original), password: 'newsecret1', password_confirmation: 'newsecret1' }
    expect(buildUpdateBody(original, form)).toEqual({ password: 'newsecret1', password_confirmation: 'newsecret1' })
  })
})

describe('helpers', () => {
  it('detects unsaved changes', () => {
    const initial = formFromUser(user())
    expect(isUserFormDirty(initial, { ...initial })).toBe(false)
    expect(isUserFormDirty(initial, { ...initial, phone: '+254700000000' })).toBe(true)
  })

  it('maps server field errors onto form fields', () => {
    expect(
      serverFieldErrors({
        email: ['The email has already been taken.'],
        'roles.0': ['The selected roles.0 is invalid.'],
        unknown: ['x'],
      }),
    ).toEqual({ email: 'The email has already been taken.', roles: 'The selected roles.0 is invalid.' })
  })

  it('compares role sets ignoring order', () => {
    expect(sameRoles(['a', 'b'], ['b', 'a'])).toBe(true)
    expect(sameRoles(['a'], ['a', 'b'])).toBe(false)
  })
})
