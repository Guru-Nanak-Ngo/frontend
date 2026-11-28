import { afterEach, describe, expect, it, vi } from 'vitest'
import { getRoleMatrix, updateRolePermissions } from '@/api/roles'
import {
  blockingPermissions,
  canGrant,
  diffPermissions,
  groupPermissions,
  roleEditBlock,
  splitPermission,
} from '../roleRules'

const hospitalAdmin = { roles: ['hospital_admin'], permissions: ['roles.view', 'roles.update', 'patients.view'] }
const superAdmin = { roles: ['super_admin'], permissions: [] }
const viewer = { roles: ['accountant'], permissions: ['roles.view'] }

describe('roleEditBlock', () => {
  it('needs roles.update', () => {
    expect(roleEditBlock(viewer, 'nurse')).toBe('no_permission')
    expect(roleEditBlock(hospitalAdmin, 'nurse')).toBeNull()
  })

  it('lets only a super admin edit the super_admin role', () => {
    expect(roleEditBlock(hospitalAdmin, 'super_admin')).toBe('super_admin_role')
    expect(roleEditBlock(superAdmin, 'super_admin')).toBeNull()
  })
})

describe('granting', () => {
  it('allows only permissions the actor holds, except for super admins', () => {
    expect(canGrant(hospitalAdmin, 'patients.view')).toBe(true)
    expect(canGrant(hospitalAdmin, 'medical_records.create')).toBe(false)
    expect(canGrant(superAdmin, 'medical_records.create')).toBe(true)
  })

  it('lists the selected permissions that block a save', () => {
    expect(blockingPermissions(hospitalAdmin, ['patients.view', 'medical_records.create', 'billing.refund'])).toEqual([
      'billing.refund',
      'medical_records.create',
    ])
    expect(blockingPermissions(superAdmin, ['medical_records.create'])).toEqual([])
  })
})

describe('helpers', () => {
  it('diffs permission sets', () => {
    expect(diffPermissions(['a.view', 'b.view'], ['b.view', 'c.view'])).toEqual({ added: ['c.view'], removed: ['a.view'] })
    expect(diffPermissions(['a.view'], ['a.view'])).toEqual({ added: [], removed: [] })
  })

  it('groups the matrix modules into permission names', () => {
    expect(groupPermissions({ users: ['view', 'create'], audit_logs: ['view'] })).toEqual([
      { module: 'users', permissions: [{ name: 'users.view', action: 'view' }, { name: 'users.create', action: 'create' }] },
      { module: 'audit_logs', permissions: [{ name: 'audit_logs.view', action: 'view' }] },
    ])
  })

  it('splits permission names', () => {
    expect(splitPermission('lab_orders.record_results')).toEqual({ module: 'lab_orders', action: 'record_results' })
    expect(splitPermission('odd')).toEqual({ module: 'odd', action: '' })
  })
})

describe('roles api', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stub(data: unknown = null) {
    const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(JSON.stringify({ success: true, message: 'OK', data, meta: {}, errors: null })),
    )
    vi.stubGlobal('fetch', fn)
    return fn
  }

  it('loads the matrix', async () => {
    const fn = stub({ modules: {}, roles: [] })
    await getRoleMatrix()
    expect(fn.mock.calls[0]?.[0]).toBe('/api/v1/roles/matrix')
  })

  it('replaces a role’s permissions with PUT', async () => {
    const fn = stub({})
    await updateRolePermissions('nurse', ['patients.view'])
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/v1/roles/nurse/permissions')
    expect(init.method).toBe('PUT')
    expect(init.body).toBe('{"permissions":["patients.view"]}')
  })
})
