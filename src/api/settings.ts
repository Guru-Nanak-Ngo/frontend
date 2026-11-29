/**
 * Admin settings (backend docs/settings.md). The backend sends a schema per
 * group, so the form is drawn from it rather than hard-coded.
 * Secrets are never returned: only { has_value, preview }.
 */
import { request, requestData } from './client'

export type SettingType = 'bool' | 'int' | 'decimal' | 'enum' | 'string' | 'email' | 'url' | 'text' | (string & {})

export interface SettingSchema {
  type: SettingType
  /** English, from the backend. */
  label?: string
  description?: string
  options?: Record<string, string>
  min?: number
  max?: number
  secret?: boolean
  default?: unknown
}

export interface SecretValue {
  has_value: boolean
  preview: string | null
}

export interface SettingsGroup {
  group: string
  label: string
  can_update: boolean
  values: Record<string, unknown>
  schema: Record<string, SettingSchema>
}

/** Every group this user may view: { key: { label, can_update, values } }. */
export async function listSettingsGroups(): Promise<Record<string, { label: string; can_update: boolean }>> {
  return requestData<Record<string, { label: string; can_update: boolean }>>('/settings')
}

export function getSettingsGroup(group: string): Promise<SettingsGroup> {
  return requestData<SettingsGroup>(`/settings/${encodeURIComponent(group)}`)
}

/** Partial update. A secret left out is kept; `null` clears it. */
export async function saveSettingsGroup(group: string, changes: Record<string, unknown>): Promise<{ data: SettingsGroup; changed: boolean }> {
  const result = await request<SettingsGroup>(`/settings/${encodeURIComponent(group)}`, { method: 'PUT', body: changes })
  return { data: result.data, changed: Object.keys(changes).length > 0 }
}

export function testMpesa(): Promise<{ environment: string; connected: boolean }> {
  return requestData<{ environment: string; connected: boolean }>('/settings/mpesa/test', { method: 'POST' })
}

/** The old callback URL stops working immediately. */
export function rotateMpesaCallback(): Promise<{ callback_url: string }> {
  return requestData<{ callback_url: string }>('/settings/mpesa/rotate-callback-token', { method: 'POST' })
}

/** Checks the saved Anthropic key with one small call made by the backend. 422 = rejected or not set, 503 = unreachable. */
export function testClaude(): Promise<{ connected: boolean; model: string }> {
  return requestData<{ connected: boolean; model: string }>('/settings/ai/test-claude', { method: 'POST' })
}

/** Checks the saved Azure Speech key and region (backend call). 422 = rejected or not set, 503 = unreachable. */
export function testSpeech(): Promise<{ connected: boolean; region: string }> {
  return requestData<{ connected: boolean; region: string }>('/settings/ai/test-speech', { method: 'POST' })
}

/** AI phone booking agent (backend docs/ai-agent.md). The token itself is returned only once, on generate. */
export interface AiAgentTokenStatus {
  configured: boolean
  created_at: string | null
  last_used_at: string | null
  expires_at: string | null
  expired: boolean
  account: { name: string; email: string; status: string } | null
}

export interface AiAgentTokenCreated extends AiAgentTokenStatus {
  token: string
  usage?: { base_url: string; header: string }
}

export function getAiAgentToken(): Promise<AiAgentTokenStatus> {
  return requestData<AiAgentTokenStatus>('/settings/ai-agent/token')
}

/** Generates, or rotates (the old token stops working at once). No `expiresInDays` = never expires. */
export function generateAiAgentToken(expiresInDays?: number): Promise<AiAgentTokenCreated> {
  return requestData<AiAgentTokenCreated>('/settings/ai-agent/token', {
    method: 'POST',
    body: expiresInDays ? { expires_in_days: expiresInDays } : {},
  })
}

/** 404 when there is no token to revoke. */
export function revokeAiAgentToken(): Promise<AiAgentTokenStatus> {
  return requestData<AiAgentTokenStatus>('/settings/ai-agent/token', { method: 'DELETE' })
}
