/**
 * Screens a signed-in user can open. Drives the header menu and the home
 * dashboard tiles. `permission` hides an entry from users who lack it; the
 * route guard and the server still enforce access.
 */
export interface NavItem {
  to: string
  labelKey: string
  descriptionKey: string
  permission?: string
  /** Shown in the header menu (the account link lives elsewhere). */
  inMenu: boolean
}

export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/reception', labelKey: 'nav.reception', descriptionKey: 'home.tiles.reception', permission: 'appointments.view', inMenu: true },
  { to: '/checkout', labelKey: 'nav.checkout', descriptionKey: 'home.tiles.checkout', permission: 'visits.checkout', inMenu: true },
  { to: '/triage', labelKey: 'nav.triage', descriptionKey: 'home.tiles.triage', permission: 'triage.view', inMenu: true },
  { to: '/doctor', labelKey: 'nav.doctor', descriptionKey: 'home.tiles.doctor', permission: 'consultations.conduct', inMenu: true },
  { to: '/registration', labelKey: 'nav.registration', descriptionKey: 'home.tiles.registration', permission: 'patients.register', inMenu: true },
  { to: '/patients', labelKey: 'nav.patients', descriptionKey: 'home.tiles.patients', permission: 'patients.view', inMenu: true },
  { to: '/admin/users', labelKey: 'nav.users', descriptionKey: 'home.tiles.users', permission: 'users.view', inMenu: true },
  { to: '/admin/roles', labelKey: 'nav.roles', descriptionKey: 'home.tiles.roles', permission: 'roles.view', inMenu: true },
  {
    to: '/admin/audit-logs',
    labelKey: 'nav.auditLogs',
    descriptionKey: 'home.tiles.auditLogs',
    permission: 'audit_logs.view',
    inMenu: true,
  },
  { to: '/lab', labelKey: 'nav.lab', descriptionKey: 'home.tiles.lab', permission: 'lab_orders.view', inMenu: true },
  { to: '/pharmacy', labelKey: 'nav.pharmacy', descriptionKey: 'home.tiles.pharmacy', permission: 'prescriptions.dispense', inMenu: true },
  { to: '/billing', labelKey: 'nav.billing', descriptionKey: 'home.tiles.billing', permission: 'billing.view', inMenu: true },
  { to: '/admin/tags', labelKey: 'nav.tags', descriptionKey: 'home.tiles.tags', permission: 'tags.view', inMenu: true },
  { to: '/admin/clinics', labelKey: 'nav.clinics', descriptionKey: 'home.tiles.clinics', permission: 'departments.manage', inMenu: true },
  { to: '/admin/settings', labelKey: 'nav.settings', descriptionKey: 'home.tiles.settings', permission: 'settings.view', inMenu: true },
  { to: '/account', labelKey: 'nav.account', descriptionKey: 'home.tiles.account', inMenu: false },
]

export function visibleNavItems(can: (permission: string) => boolean): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.permission || can(item.permission))
}
