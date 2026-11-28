/** Turns a settings group into form state and back. Pure, unit-tested. */
import type { SecretValue, SettingSchema, SettingsGroup } from '@/api/settings'

/** What the form holds per field. Secrets start empty ("keep"). */
export type FieldValue = string | boolean

export interface SettingsForm {
  values: Record<string, FieldValue>
  /** Secret keys the admin chose to clear (send null). */
  clearSecrets: string[]
}

export function isSecretValue(value: unknown): value is SecretValue {
  return typeof value === 'object' && value !== null && 'has_value' in value
}

export function inputKind(schema: SettingSchema): 'checkbox' | 'number' | 'select' | 'textarea' | 'email' | 'url' | 'password' | 'text' {
  if (schema.secret) return 'password'
  switch (schema.type) {
    case 'bool':
      return 'checkbox'
    case 'int':
    case 'decimal':
      return 'number'
    case 'enum':
      return 'select'
    case 'text':
      return 'textarea'
    case 'email':
      return 'email'
    case 'url':
      return 'url'
    default:
      return 'text'
  }
}

export function formFromGroup(group: SettingsGroup): SettingsForm {
  const values: Record<string, FieldValue> = {}
  for (const [key, schema] of Object.entries(group.schema)) {
    const raw = group.values[key]
    if (schema.secret) values[key] = ''
    else if (schema.type === 'bool') values[key] = Boolean(raw)
    else values[key] = raw === null || raw === undefined ? '' : String(raw)
  }
  return { values, clearSecrets: [] }
}

function toApi(schema: SettingSchema, value: FieldValue): unknown {
  if (schema.type === 'bool') return Boolean(value)
  const text = String(value).trim()
  if (text === '') return null
  if (schema.type === 'int') return Number.parseInt(text, 10)
  if (schema.type === 'decimal') return Number.parseFloat(text)
  return text
}

/**
 * Only what changed. Secrets: sent only if a new value was typed, or `null`
 * if the admin chose to clear it; otherwise left out (kept).
 */
export function buildChanges(group: SettingsGroup, form: SettingsForm): Record<string, unknown> {
  const changes: Record<string, unknown> = {}
  for (const [key, schema] of Object.entries(group.schema)) {
    const value = form.values[key] ?? ''
    if (schema.secret) {
      if (form.clearSecrets.includes(key)) changes[key] = null
      else if (String(value).trim() !== '') changes[key] = String(value).trim()
      continue
    }
    const next = toApi(schema, value)
    const current = group.values[key] ?? null
    const same =
      schema.type === 'int' || schema.type === 'decimal'
        ? (current === null && next === null) || Number(current) === next
        : current === next
    if (!same) changes[key] = next
  }
  return changes
}

/** Client checks from the schema (min/max, required number format). The server validates too. */
export function validateSettings(group: SettingsGroup, form: SettingsForm): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const [key, schema] of Object.entries(group.schema)) {
    if (schema.type !== 'int' && schema.type !== 'decimal') continue
    const text = String(form.values[key] ?? '').trim()
    if (text === '') continue
    const n = Number(text)
    if (!Number.isFinite(n) || (schema.type === 'int' && !Number.isInteger(n))) errors[key] = 'settings.validation.number'
    else if (schema.min !== undefined && n < schema.min) errors[key] = 'settings.validation.min'
    else if (schema.max !== undefined && n > schema.max) errors[key] = 'settings.validation.max'
  }
  return errors
}
