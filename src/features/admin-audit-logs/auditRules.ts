/** Display helpers for audit entries. Pure functions, unit-tested. */
import type { AuditLogEntry } from '@/api/auditLogs'

export interface ChangeRow {
  field: string
  before: unknown
  after: unknown
}

/** One row per field that appears in old or new values, in a stable order. */
export function changeRows(entry: Pick<AuditLogEntry, 'old_values' | 'new_values'>): ChangeRow[] {
  const before = entry.old_values ?? {}
  const after = entry.new_values ?? {}
  const fields = [...new Set([...Object.keys(before), ...Object.keys(after)])]
  return fields.map((field) => ({ field, before: before[field], after: after[field] }))
}

/** Renders a stored value as text. `null` when there is nothing to show. */
export function displayValue(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null
  if (Array.isArray(value)) return value.length ? value.map((v) => displayValue(v) ?? '').join(', ') : null
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

/** Client check before sending: `to` may not be before `from` (YYYY-MM-DD strings). */
export function dateRangeError(from: string, to: string): string | null {
  return from && to && to < from ? 'audit.validation.toBeforeFrom' : null
}

/** i18n key for an event, with a fallback for events the UI doesn't know yet. */
export function eventLabelKey(event: string, known: readonly string[]): string {
  return known.includes(event) ? `audit.events.${event}` : 'audit.events.unknown'
}

export function eventTone(event: string): 'neutral' | 'success' | 'warning' | 'alert' {
  if (event === 'login_failed' || event === 'deleted' || event === 'force_deleted') return 'alert'
  if (event === 'status_changed' || event === 'roles_changed' || event === 'permissions_changed') return 'warning'
  if (event === 'password_changed') return 'warning'
  return 'neutral'
}
