/**
 * Rules for the staff account screens. The backend enforces all of them;
 * these only decide what the UI offers, so staff aren't shown actions that
 * will be refused.
 */
import type { Role } from '@/api/roles'
import type { CreateUserBody, UpdateUserBody, User } from '@/api/users'

export const SUPER_ADMIN = 'super_admin'

export interface Actor {
  id: string
  roles: string[]
}

/** Why the actor can't change the target's status, roles or account, if they can't. */
export type ManageBlock = 'self' | 'super_admin_protected' | null

export function manageBlock(actor: Actor, target: User): ManageBlock {
  if (actor.id === target.id) return 'self'
  const targetIsSuperAdmin = (target.roles ?? []).includes(SUPER_ADMIN)
  if (targetIsSuperAdmin && !actor.roles.includes(SUPER_ADMIN)) return 'super_admin_protected'
  return null
}

/** Only a super admin may hand out the super admin role. */
export function assignableRoles(actor: Actor, roles: Role[]): Role[] {
  return actor.roles.includes(SUPER_ADMIN) ? roles : roles.filter((role) => role.name !== SUPER_ADMIN)
}

export interface UserForm {
  name: string
  email: string
  phone: string
  employee_no: string
  password: string
  password_confirmation: string
  roles: string[]
}

export type UserFormField = keyof UserForm
/** Field → i18n key. */
export type UserFormErrors = Partial<Record<UserFormField, string>>

export const PASSWORD_MIN_LENGTH = 8
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function emptyUserForm(): UserForm {
  return { name: '', email: '', phone: '', employee_no: '', password: '', password_confirmation: '', roles: [] }
}

export function formFromUser(user: User): UserForm {
  return {
    ...emptyUserForm(),
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
    employee_no: user.employee_no ?? '',
    roles: [...(user.roles ?? [])],
  }
}

export function validateUserForm(form: UserForm, mode: 'create' | 'edit'): UserFormErrors {
  const errors: UserFormErrors = {}
  const name = form.name.trim()
  const email = form.email.trim()

  if (!name) errors.name = 'users.validation.nameRequired'
  else if (name.length > 255) errors.name = 'users.validation.nameTooLong'

  if (!email) errors.email = 'users.validation.emailRequired'
  else if (!EMAIL_PATTERN.test(email) || email.length > 255) errors.email = 'users.validation.emailInvalid'

  if (form.phone.trim().length > 30) errors.phone = 'users.validation.phoneTooLong'
  if (form.employee_no.trim().length > 50) errors.employee_no = 'users.validation.employeeNoTooLong'

  const passwordNeeded = mode === 'create' || form.password !== ''
  if (passwordNeeded) {
    if (!form.password) errors.password = 'users.validation.passwordRequired'
    else if (form.password.length < PASSWORD_MIN_LENGTH) errors.password = 'users.validation.passwordTooShort'
    if (form.password !== form.password_confirmation) {
      errors.password_confirmation = 'users.validation.passwordMismatch'
    }
  }

  if (mode === 'create' && form.roles.length === 0) errors.roles = 'users.validation.rolesRequired'

  return errors
}

function optional(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function buildCreateBody(form: UserForm): CreateUserBody {
  const body: CreateUserBody = {
    name: form.name.trim(),
    email: form.email.trim(),
    password: form.password,
    password_confirmation: form.password_confirmation,
    roles: [...form.roles],
  }
  const phone = optional(form.phone)
  const employeeNo = optional(form.employee_no)
  if (phone) body.phone = phone
  if (employeeNo) body.employee_no = employeeNo
  return body
}

/** Only the fields that changed. A blank password means "keep the current one". */
export function buildUpdateBody(original: User, form: UserForm): UpdateUserBody {
  const body: UpdateUserBody = {}
  const name = form.name.trim()
  const email = form.email.trim()
  const phone = optional(form.phone)
  const employeeNo = optional(form.employee_no)

  if (name !== original.name) body.name = name
  if (email !== original.email) body.email = email
  if (phone !== (original.phone ?? null)) body.phone = phone
  if (employeeNo !== (original.employee_no ?? null)) body.employee_no = employeeNo
  if (form.password) {
    body.password = form.password
    body.password_confirmation = form.password_confirmation
  }
  return body
}

export function isUserFormDirty(initial: UserForm, current: UserForm): boolean {
  return JSON.stringify(initial) !== JSON.stringify(current)
}

/**
 * Maps server 422 field names onto form fields: `roles.0` → `roles`.
 * Server messages are English only (open question Q6), so they are shown as given.
 */
export function serverFieldErrors(fieldErrors: Record<string, string[]>): Partial<Record<UserFormField, string>> {
  const fields: UserFormField[] = ['name', 'email', 'phone', 'employee_no', 'password', 'password_confirmation', 'roles']
  const result: Partial<Record<UserFormField, string>> = {}
  for (const [key, messages] of Object.entries(fieldErrors)) {
    const field = fields.find((f) => key === f || key.startsWith(`${f}.`))
    const message = messages[0]
    if (field && message && !result[field]) result[field] = message
  }
  return result
}

export function sameRoles(a: string[], b: string[]): boolean {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join()
}
