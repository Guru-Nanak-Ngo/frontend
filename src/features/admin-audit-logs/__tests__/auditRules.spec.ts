import { afterEach, describe, expect, it, vi } from 'vitest'
import { AUDIT_EVENTS, auditLogQuery, listAuditLogs } from '@/api/auditLogs'
import { changeRows, dateRangeError, displayValue, eventLabelKey, eventTone } from '../auditRules'

describe('auditLogQuery', () => {
  it('joins events and drops empty values', () => {
    expect(auditLogQuery({})).toBe('')
    expect(auditLogQuery({ event: ['login', 'login_failed'], tag: '', from: '2026-11-01', page: 2 })).toBe(
      '?event=login%2Clogin_failed&from=2026-11-01&page=2',
    )
    expect(auditLogQuery({ event: [] })).toBe('')
  })

  it('sends subject_type and subject_id only as a pair', () => {
    expect(auditLogQuery({ subject_type: 'user', subject_id: '01abc' })).toBe('?subject_type=user&subject_id=01abc')
    expect(auditLogQuery({ subject_id: '01abc' })).toBe('')
    expect(auditLogQuery({ subject_type: 'user' })).toBe('')
  })

  it('calls the audit endpoint', async () => {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data: [], meta: {}, errors: null })),
    )
    vi.stubGlobal('fetch', fn)
    await listAuditLogs({ user_id: '01abc' })
    expect(fn.mock.calls[0]?.[0]).toBe('/api/v1/audit-logs?user_id=01abc')
  })

  afterEach(() => vi.unstubAllGlobals())
})

describe('changeRows', () => {
  it('lists every field from before and after', () => {
    expect(
      changeRows({ old_values: { status: 'active' }, new_values: { status: 'suspended', reason: 'Contract ended' } }),
    ).toEqual([
      { field: 'status', before: 'active', after: 'suspended' },
      { field: 'reason', before: undefined, after: 'Contract ended' },
    ])
  })

  it('handles entries without values', () => {
    expect(changeRows({ old_values: null, new_values: null })).toEqual([])
  })
})

describe('displayValue', () => {
  it('formats values for display', () => {
    expect(displayValue(null)).toBeNull()
    expect(displayValue('')).toBeNull()
    expect(displayValue([])).toBeNull()
    expect(displayValue(['nurse', 'supervisor'])).toBe('nurse, supervisor')
    expect(displayValue(3)).toBe('3')
    expect(displayValue(false)).toBe('false')
    expect(displayValue({ a: 1 })).toBe('{"a":1}')
  })
})

describe('helpers', () => {
  it('rejects a date range that ends before it starts', () => {
    expect(dateRangeError('2026-11-10', '2026-11-01')).toBe('audit.validation.toBeforeFrom')
    expect(dateRangeError('2026-11-01', '2026-11-01')).toBeNull()
    expect(dateRangeError('', '2026-11-01')).toBeNull()
  })

  it('falls back for unknown events', () => {
    expect(eventLabelKey('login', AUDIT_EVENTS)).toBe('audit.events.login')
    expect(eventLabelKey('something_new', AUDIT_EVENTS)).toBe('audit.events.unknown')
  })

  it('highlights security-relevant events', () => {
    expect(eventTone('login_failed')).toBe('alert')
    expect(eventTone('roles_changed')).toBe('warning')
    expect(eventTone('login')).toBe('neutral')
  })
})
