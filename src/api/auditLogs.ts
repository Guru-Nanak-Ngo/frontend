/**
 * Audit logs (docs/api-contract.md → Audit logs). Read-only, append-only.
 * Entries may hold sensitive values: never log them or put them in URLs.
 */
import { request, requestData, type ApiResult } from './client'

export const AUDIT_EVENTS = [
  'login',
  'login_failed',
  'logout',
  'password_changed',
  'status_changed',
  'roles_changed',
  'permissions_changed',
  'created',
  'updated',
  'deleted',
  'restored',
  'force_deleted',
  'viewed',
] as const
export type AuditEvent = (typeof AUDIT_EVENTS)[number]

export const AUDIT_TAGS = ['auth', 'security', 'rbac', 'console'] as const

/** Record types the backend audits (its morph map, backend `2b2370d`). */
export const AUDIT_SUBJECT_TYPES = [
  'user',
  'role',
  'permission',
  'patient',
  'appointment',
  'appointment_fee',
  'payment',
  'department',
  'practitioner',
  'practitioner_schedule',
  'schedule_exception',
  'visit',
  'patient_tag',
] as const
export type AuditSubjectType = (typeof AUDIT_SUBJECT_TYPES)[number]

export type AuditValues = Record<string, unknown> | null

export interface AuditLogEntry {
  id: string
  /** Typed as string: the backend may add events before the front end knows them. */
  event: string
  actor: { id: string | null; name: string | null; roles: string[] } | null
  subject: { type: string; id: string } | null
  old_values: AuditValues
  new_values: AuditValues
  tags: string[]
  ip_address: string | null
  user_agent: string | null
  request_id: string | null
  method: string | null
  url: string | null
  created_at: string | null
}

export interface AuditLogParams {
  user_id?: string
  event?: string[]
  subject_type?: AuditSubjectType | ''
  subject_id?: string
  tag?: string
  request_id?: string
  from?: string
  to?: string
  page?: number
  per_page?: number
}

/** Builds the query string. Events go comma-separated; empty values are left out. */
export function auditLogQuery(params: AuditLogParams): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    if (Array.isArray(value)) {
      if (value.length) query.set(key, value.join(','))
      continue
    }
    query.set(key, String(value))
  }
  // subject_id is only valid together with subject_type.
  if (!query.has('subject_type')) query.delete('subject_id')
  if (!query.has('subject_id')) query.delete('subject_type')
  const text = query.toString()
  return text ? `?${text}` : ''
}

export function listAuditLogs(params: AuditLogParams = {}, signal?: AbortSignal): Promise<ApiResult<AuditLogEntry[]>> {
  return request<AuditLogEntry[]>(`/audit-logs${auditLogQuery(params)}`, { signal })
}

export function getAuditLog(id: string): Promise<AuditLogEntry> {
  return requestData<AuditLogEntry>(`/audit-logs/${encodeURIComponent(id)}`)
}
