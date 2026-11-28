# API Contract (Front End View)

The only source for endpoints and fields the front end may use. **Do not invent fields.** If you need something that isn't here, add it under [Proposed](#proposed-not-built-yet) and ask the backend owner.

- **Live** endpoints exist in the backend today. The backend docs (`backend/docs/*.md`) are the detailed reference. This file summarises them.
- **Proposed** endpoints don't exist yet. Don't build against them as if they were final. The backend owner must agree to each shape first.

Last checked against backend commit `45c5dad` (2026-11-28).

---

## Conventions (live)

**Base URL:** `<host>/api/v1`. Breaking changes will ship as `/api/v2`.

**Headers**

| Header | Value |
| --- | --- |
| `Accept` | `application/json` (always) |
| `Content-Type` | `application/json` (requests with a body) |
| `Authorization` | `Bearer <token>`, on every endpoint except `status` and `auth/login` |
| `X-Request-Id` | Optional. The server always echoes it back and exposes it through CORS. Show it in error screens so staff can quote it. It contains no patient data |

**Envelope.** Every response, success or error, has this shape:

```json
{ "success": true, "message": "OK", "data": {}, "meta": {}, "errors": null }
```

- `data` is the payload (object, array or `null`). The API client should unwrap it.
- `meta.pagination` on lists: `{ current_page, per_page, total, last_page }`. Query: `?page=`, `?per_page=` (max 100).
- `errors` is filled only on `422`: `{ "<field>": ["message", ...] }`. Map these onto form fields.
- `message` is meant to be safe for a toast, but it comes back in English only. Show our own i18n text and use the server's `message` only as a fallback. See open question Q6.

**Status codes the UI must handle**

| Status | Meaning | UI behaviour |
| --- | --- | --- |
| 401 | Token missing, expired or revoked | Clear the token and go to login. Keep unsaved drafts if possible |
| 403 | Logged in but not permitted, or account suspended at login | Access-denied state. Never a blank screen |
| 404 | Unknown route or record | Not-found state |
| 422 | Validation | Inline field errors from `errors` |
| 429 | Rate limited (login: 5/min per email + IP; API: 120/min per user) | "Slow down, try again" message. Don't auto-retry in a loop |
| 5xx | Server error | Generic error with the request ID |

**IDs.** Records are addressed by ULID (`"id": "01JD..."`), never by a numeric id. ULIDs are opaque, so they are fine in route params.

---

## Live endpoints

### Health

| Method | Path | Auth | Returns |
| --- | --- | --- | --- |
| GET | `/status` | public | `data: { name, version, time }` |

### Auth (`backend/docs/auth.md`)

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/auth/login` | `email`, `password`, `device_name` (≤100, e.g. "Reception PC 2") | `data: { token, token_type, expires_at, user, roles, permissions }` |
| GET | `/auth/me` | none | `data: { user, roles, permissions }`. Call it on app start |
| POST | `/auth/logout` | none | Revokes this device's token |
| POST | `/auth/logout-all` | none | Revokes every token for the user |
| POST | `/auth/change-password` | `current_password`, `password`, `password_confirmation` | Other devices are logged out |

- Tokens expire after 7 days by default (`SANCTUM_EXPIRATION`).
- **Token storage:** in memory, plus `sessionStorage` so a page reload doesn't log the user out. Never `localStorage`: these are shared workstations. The token isn't patient data, but treat it as a secret: never log it, and never put it in a URL.
- Login failure gives `422` with `errors.email`. A suspended account gives `403`.

### Users (admin screens, `backend/docs/users.md`)

User object: `{ id, name, email, phone, employee_no, status: "active" | "suspended", roles: string[], last_login_at, created_at, updated_at }`.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/users` | `users.view` | Query: `search`, `role`, `status`, `sort` (`name` \| `email` \| `created_at` \| `last_login_at`), `direction`, `per_page`, `page` |
| POST | `/users` | `users.create` | `name`, `email`, `phone?`, `employee_no?`, `password`, `password_confirmation`, `status?`, `roles[]` |
| GET | `/users/{id}` | `users.view` | |
| PUT/PATCH | `/users/{id}` | `users.update` | Partial update. A password change logs the user out everywhere |
| DELETE | `/users/{id}` | `users.delete` | Soft delete |
| PATCH | `/users/{id}/status` | `users.suspend` | `status`, `reason?` (≤500, saved to the audit log) |
| PUT | `/users/{id}/roles` | `users.assign_roles` | `roles[]` replaces all roles |

Users can't change their own roles or status, or delete themselves (`422`). Only `super_admin` can touch a `super_admin` (`403`).

### Roles and permissions (`backend/docs/roles-permissions.md`)

| Method | Path | Permission |
| --- | --- | --- |
| GET | `/roles` | `roles.view` |
| GET | `/roles/{name}` | `roles.view` |
| GET | `/roles/matrix` | `roles.view` (one call for an admin permission grid) |
| GET | `/permissions` | `roles.view` |
| PUT | `/roles/{name}/permissions` | `roles.update` |

Role object: `{ name, label, description, is_system, users_count, permissions[] }`.

---

## Proposed (not built yet)

Nothing below exists in the backend. Each entry lists only what `CLAUDE.md` already requires. Field names are open until the backend owner confirms them. Track each one in [open-questions.md](open-questions.md).

| # | Area | What the UI needs | Notes from CLAUDE.md |
| --- | --- | --- | --- |
| P1 | Patients | Create, read, update and search patients. A permanent patient number (`PT-000123`) | Search by name must return same-name patients separately. Patients are currently only `users` with role `patient` (Q3) |
| P2 | Possible duplicates | `possible_duplicates` on patient search, registration and SHA lookup. A way to **link** records and record who confirmed | Flag, never merge. No merge endpoint |
| P3 | Name alert | A flag on the patient for the banner and ward lists | Visible at a glance |
| P4 | Visits and queue | Visit with `status` (values in CLAUDE.md), queue token (`C-014`), `allowed_actions[]` | Never hard-code transitions. The UI only offers `allowed_actions` |
| P5 | SHA lookup | Takes an ID type and number. Returns a state: found, not found, ineligible or unavailable. Returns prefill fields with their source, plus `possible_duplicates` | Backend calls SHA. A failure never blocks registration ("unverified") |
| P6 | Terminology | Searchable diagnosis and medicine pickers that return a code and a label | Store the code with the entry |
| P7 | DHA records | Read-only prior records with source and date. A separate audited "import item" action | Never merged automatically |
| P8 | Vitals and notes | Scoped to visits assigned to or covered by the doctor. `403` otherwise | Matches the `_own` permission pattern? (Q2) |
| P9 | Lab, imaging | Lab order steps (values in CLAUDE.md) and `allowed_actions` | `lab_orders.*` permissions exist, endpoints don't |
| P10 | Theatre, inventory, shift cover | Theatre steps (values in CLAUDE.md). Cover suggestions are proposals that staff confirm | `supervisor` role proposed in [backend-rbac-proposal.md](backend-rbac-proposal.md) |
| P11 | Audit logs | List view for admins | `audit_logs.view` exists. `backend/docs/README.md` links `audit-logs.md`, but the file is missing |
| P12 | Confirmation audit | Every automated proposal (duplicate, drafted note, cover) records the confirming user | Probably a field on each confirm action (Q7) |
