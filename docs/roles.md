# Roles and Permissions

**Status:** Adopted by the front end on 2026-11-28. Waiting for the backend to add `supervisor` and the new modules (see [backend-rbac-proposal.md](backend-rbac-proposal.md), tracked as B6 in [team-requests.md](team-requests.md)).

We use the backend's role keys, plus one new role: `supervisor`. This list covers the seven original front-end roles and the nine backend roles.

## The ten roles

| # | Role key | Old front-end name | Main job | Logs in to web app |
| --- | --- | --- | --- | --- |
| 1 | `super_admin` | part of `admin` | IT/system owner. Full access, manages other admins | yes |
| 2 | `hospital_admin` | `admin` | Staff accounts, roles, settings, reports, audit logs. Read-only on clinical data | yes |
| 3 | `supervisor` **(new)** | `supervisor` | Theatre scheduling, inventory, shift cover. Confirms cover suggestions | yes |
| 4 | `receptionist` | `front_office` | Registration, SHA lookup, duplicate flags, appointments, queue tokens, invoices | yes |
| 5 | `nurse` | `nurse` | Triage, vitals, nursing notes, ward | yes |
| 6 | `doctor` | `doctor` | Consultations, notes, diagnoses, prescriptions, lab, imaging and theatre requests. **Only for visits assigned to them or covered by them** | yes |
| 7 | `lab_technician` | `lab_tech` | Lab **and imaging**: samples, results, verification, release | yes |
| 8 | `pharmacist` | `pharmacy` | Dispensing and pharmacy stock | yes |
| 9 | `accountant` | none | Billing, fee clearance, refunds, financial reports | yes |
| 10 | `patient` | none | Self-service through mobile and the voice agent. Own records only | **no** |

### Service accounts

| Role key | Proposed by | Purpose | Signs in to the web app |
| --- | --- | --- | --- |
| `ai_agent` | **backend `6f6e0e1` (built)** | "AI Booking Agent" service account for the AI phone agent: finds patients, books, reschedules and cancels appointments. Signs in only with a long-lived token that admins generate, rotate or revoke in Settings (`/settings/ai-agent/token`). Its bookings have `channel: ai_agent` | **no** (no password login) |
| `voice_agent` | voice-agent team (`voice-agent/docs/backend-requirements.md`) | The voice team's earlier proposal for the same job. **Superseded by `ai_agent`** unless the voice team needs survey feedback too (Q12) | **no** |

These aren't among the ten staff and patient roles. The UI shows their labels and refuses a web session for them (`NON_WEB_ROLES` in `src/stores/auth.ts`).

## Design rules

1. **Permissions, not role names.** Menus, routes and buttons check `permissions` from `/auth/me`:
   ```ts
   const can = (p: string) => auth.permissions.includes(p)
   ```
   The server enforces every permission. Every screen also handles `403`.
2. **Combine roles instead of creating hybrid roles.** A user can hold several roles. For example, a ward in-charge is `nurse` + `supervisor`, and a cashier at reception is `receptionist` + `accountant`.
3. **Covering is a scope, not a role.** A covering doctor gets access through an assignment or cover record that the backend policy checks. It is never a temporary role.
4. **Imaging belongs to `lab_technician`** for now. A separate `radiographer` role can be added later by editing `config/rbac.php` only.
5. **`patient` and `voice_agent` never sign in here.** A user who holds only these roles gets the access-denied screen (`NON_WEB_ROLES` in `src/stores/auth.ts`).
6. **Labels come from i18n.** The UI shows `roles.<key>` from `en.json` / `sw.json`, never the raw key.

## Permissions per role

> **Backend update (`dd3c4fd`, 2026-11-29):** the backend added `departments`, `schedules` and `payments` modules, and many more `appointments` actions (`approve`, `check_in`, `start`, `complete`, `mark_no_show`, `reschedule`). The table below shows only the earlier modules. For the authoritative, current list, see `backend/docs/roles-permissions.md` or call `GET /api/v1/roles/matrix`. The roles editor screen reads it live.

**Live** permissions exist in the backend today. **New** permissions are proposed in [backend-rbac-proposal.md](backend-rbac-proposal.md). Until the backend ships a new permission, the matching screen stays hidden.

| Role | Live (today) | New (proposed) |
| --- | --- | --- |
| `super_admin` | `*` | `*` |
| `hospital_admin` | `users.*`, `roles.*`, `settings.*`, `reports.*`, patient and appointment management, `*.view`, `audit_logs.view` | none needed: `*.view` already covers the new modules |
| `supervisor` | none (role doesn't exist yet) | `theatre.*`, `inventory.*`, `shifts.*`, plus `patients.view`, `appointments.view`, `visits.view`, `pharmacy.view`, `reports.view` |
| `receptionist` | patients (view, create, update), appointments (all except `_own`), billing (view, create, update) | `visits.view`, `visits.create`, `visits.update`, `patient_links.view`, `patient_links.create` |
| `nurse` | patients (view, create, update), `appointments.view`, medical_records (view, create, update), `prescriptions.view`, `lab_orders.view` | `vitals.*`, `visits.view`, `visits.update`, `patient_links.view`, `patient_links.create` |
| `doctor` | patients (view, create, update), appointments (view, create, update), `medical_records.*` (not `_own`), prescriptions (view, create, update, delete), lab_orders (view, create, update), `reports.view` | `visits.view`, `visits.update`, `vitals.view`, `imaging.view`, `imaging.create`, `theatre.view`, `theatre.request`, `patient_links.view` |
| `lab_technician` | `patients.view`, `lab_orders.view`, `lab_orders.update`, `lab_orders.record_results` | `imaging.view`, `imaging.update`, `imaging.record_results` |
| `pharmacist` | `patients.view`, `prescriptions.view`, `prescriptions.dispense`, `pharmacy.*` | none |
| `accountant` | `patients.view`, `appointments.view`, `pharmacy.view`, `billing.*` (not `_own`), `reports.*` | `visits.view` |
| `patient` | `*_own` actions only | none |

There is deliberately **no merge permission**. `patient_links` can only flag and link records (flag, never merge).

For the full live matrix, see `backend/docs/roles-permissions.md` or call `GET /api/v1/roles/matrix`.

## Demo logins

The backend seeds one fictional login per role (see [getting-started.md](getting-started.md)). There is no `supervisor` login until the backend adds the role. The proposal asks for `supervisor@gurunanak.test`.
