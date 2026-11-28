# Roles and Permissions

## Two role lists that don't match yet

`CLAUDE.md` defines **seven** front-end roles. The backend (`config/rbac.php`) defines **nine**. Until the team agrees on one list (open question Q1), the front end **must not branch on role names**. Build menus and guards from the `permissions` array returned by `/auth/login` and `/auth/me`:

```ts
const can = (p: string) => auth.permissions.includes(p)
```

The server still enforces every permission. Hiding a button isn't security, so every screen also handles `403`.

| CLAUDE.md role | Closest backend role | Gap |
| --- | --- | --- |
| `front_office` | `receptionist` | Name differs |
| `nurse` | `nurse` | Matches |
| `doctor` | `doctor` | The backend has no "assigned or covered visits only" scope yet |
| `lab_tech` | `lab_technician` | Name differs. Imaging isn't modelled yet |
| `pharmacy` | `pharmacist` | Name differs |
| `supervisor` | none | Missing: theatre scheduling, inventory, shift cover |
| `admin` | `hospital_admin` (and `super_admin`) | The backend splits admin in two |
| none | `accountant` | Not in CLAUDE.md |
| none | `patient` | Self-service on mobile and web. Not a staff role |

## Backend permission modules

Permission names are `<module>.<action>`. An action ending in `_own` means the user may act only on their own records.

| Module | Actions |
| --- | --- |
| `users` | view, create, update, delete, suspend, assign_roles |
| `roles` | view, update |
| `patients` | view, create, update, delete, view_own, update_own |
| `appointments` | view, create, update, cancel, view_own, create_own, cancel_own |
| `medical_records` | view, create, update, delete, view_own |
| `prescriptions` | view, create, update, delete, dispense, view_own |
| `lab_orders` | view, create, update, delete, record_results, view_own |
| `pharmacy` | view, create, update, delete |
| `billing` | view, create, update, delete, refund, view_own |
| `reports` | view, export |
| `audit_logs` | view |
| `settings` | view, update |

For the full role × permission matrix, see `backend/docs/roles-permissions.md`, or call `GET /api/v1/roles/matrix`.

## Rules for the UI

- Re-fetch `/auth/me` on app start and after a role change. Permissions can change between sessions.
- A missing permission hides the menu entry. A `403` from the server shows the access-denied state.
- Doctors see vitals and notes only for visits assigned to or covered by them (CLAUDE.md). The backend doesn't enforce this yet (Q2), so the UI must not assume it is enforced.
