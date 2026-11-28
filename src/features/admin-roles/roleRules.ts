/**
 * Rules for the roles and permissions screens. They mirror the backend
 * RolePolicy so the UI doesn't offer saves that will be refused:
 * - only a super admin may edit the super_admin role;
 * - a save replaces the whole list, and every permission in it must be one
 *   the editor holds (super admins hold everything).
 */
export const SUPER_ADMIN = 'super_admin'

export interface RoleActor {
  roles: string[]
  permissions: string[]
}

export type RoleEditBlock = 'no_permission' | 'super_admin_role' | null

export function roleEditBlock(actor: RoleActor, roleName: string): RoleEditBlock {
  const isSuperAdmin = actor.roles.includes(SUPER_ADMIN)
  if (!isSuperAdmin && !actor.permissions.includes('roles.update')) return 'no_permission'
  if (roleName === SUPER_ADMIN && !isSuperAdmin) return 'super_admin_role'
  return null
}

/** Can the actor include this permission in a save? */
export function canGrant(actor: RoleActor, permission: string): boolean {
  return actor.roles.includes(SUPER_ADMIN) || actor.permissions.includes(permission)
}

/** Selected permissions the actor doesn't hold: the backend refuses the save while any remain. */
export function blockingPermissions(actor: RoleActor, selected: string[]): string[] {
  return selected.filter((permission) => !canGrant(actor, permission)).sort()
}

export interface PermissionDiff {
  added: string[]
  removed: string[]
}

export function diffPermissions(before: string[], after: string[]): PermissionDiff {
  const was = new Set(before)
  const now = new Set(after)
  return {
    added: [...now].filter((p) => !was.has(p)).sort(),
    removed: [...was].filter((p) => !now.has(p)).sort(),
  }
}

export interface PermissionGroup {
  module: string
  permissions: { name: string; action: string }[]
}

/** Turns the matrix `modules` map into ordered groups of full permission names. */
export function groupPermissions(modules: Record<string, string[]>): PermissionGroup[] {
  return Object.entries(modules).map(([module, actions]) => ({
    module,
    permissions: actions.map((action) => ({ name: `${module}.${action}`, action })),
  }))
}

/** Splits `module.action`. Unknown shapes come back with an empty action. */
export function splitPermission(permission: string): { module: string; action: string } {
  const dot = permission.indexOf('.')
  return dot === -1 ? { module: permission, action: '' } : { module: permission.slice(0, dot), action: permission.slice(dot + 1) }
}
