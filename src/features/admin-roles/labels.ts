/** Translated labels for roles, modules and actions, with raw-key fallbacks for new ones. */
import { t } from '@/i18n'
import { splitPermission } from './roleRules'

function translated(key: string, fallback: string): string {
  const text = t(key)
  return text === key ? fallback : text
}

export function roleLabel(name: string, serverLabel?: string): string {
  return translated(`roles.${name}`, serverLabel ?? name)
}

export function moduleLabel(module: string): string {
  return translated(`permissions.modules.${module}`, module)
}

export function actionLabel(action: string): string {
  return translated(`permissions.actions.${action}`, action)
}

export function permissionLabel(permission: string): string {
  const { module, action } = splitPermission(permission)
  return action ? `${moduleLabel(module)}: ${actionLabel(action)}` : permission
}
