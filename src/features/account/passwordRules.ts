/**
 * Client checks for changing your own password. They mirror the backend's
 * local policy (8+ characters, letters and numbers). Production is stricter
 * (10+, mixed case, symbols, breach check); the server's 422 covers that.
 */
export interface PasswordChangeForm {
  current_password: string
  password: string
  password_confirmation: string
}

export type PasswordChangeField = keyof PasswordChangeForm
/** Field → i18n key. */
export type PasswordChangeErrors = Partial<Record<PasswordChangeField, string>>

export const MIN_PASSWORD_LENGTH = 8

export function emptyPasswordChangeForm(): PasswordChangeForm {
  return { current_password: '', password: '', password_confirmation: '' }
}

export function validatePasswordChange(form: PasswordChangeForm): PasswordChangeErrors {
  const errors: PasswordChangeErrors = {}
  if (!form.current_password) errors.current_password = 'account.validation.currentRequired'

  if (!form.password) errors.password = 'account.validation.newRequired'
  else if (form.password.length < MIN_PASSWORD_LENGTH) errors.password = 'account.validation.tooShort'
  else if (!/\p{L}/u.test(form.password) || !/\p{N}/u.test(form.password)) {
    errors.password = 'account.validation.lettersAndNumbers'
  } else if (form.password === form.current_password) errors.password = 'account.validation.sameAsCurrent'

  if (form.password && form.password !== form.password_confirmation) {
    errors.password_confirmation = 'account.validation.mismatch'
  }
  return errors
}

/** Maps server 422 field names onto form fields. Server text is English only (Q6). */
export function passwordServerErrors(fieldErrors: Record<string, string[]>): Partial<Record<PasswordChangeField, string>> {
  const fields: PasswordChangeField[] = ['current_password', 'password', 'password_confirmation']
  const result: Partial<Record<PasswordChangeField, string>> = {}
  for (const field of fields) {
    const message = fieldErrors[field]?.[0]
    if (message) result[field] = message
  }
  return result
}

export function isPasswordFormDirty(form: PasswordChangeForm): boolean {
  return form.current_password !== '' || form.password !== '' || form.password_confirmation !== ''
}
