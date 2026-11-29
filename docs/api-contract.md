# API Contract (Front End View)

The only source for endpoints and fields the front end may use. **Do not invent fields.** If you need something that isn't here, add it under [Proposed](#proposed-not-built-yet) and ask the backend owner.

- **Live** endpoints exist in the backend today. The backend docs (`backend/docs/*.md`) are the detailed reference. This file summarises them.
- **Proposed** endpoints don't exist yet. Don't build against them as if they were final. The backend owner must agree to each shape first.

Last checked against backend commit `6f6e0e1` (2026-11-29). What we're asking the backend for, in priority order: [team-requests.md](team-requests.md).

---

## Conventions (live)

**Base URL:** `<host>/api/v1`. Breaking changes will ship as `/api/v2`. The browser always calls `/api/v1` on the front end's own origin. The Vite dev proxy (development) or `server.mjs` (production) forwards it to the backend.

| Environment | Backend base URL (from `backend/docs/README.md`) |
| --- | --- |
| Local | `http://localhost:8000/api/v1` |
| Hosted (backend team's deployment) | `https://nanak-api.techlup.co.ke/api/v1` |

The front end never hard-codes either. The browser calls `VITE_API_BASE_URL` (default `/api/v1`, same origin), and the dev proxy or reverse proxy forwards it. The hosted URL is on the public internet, which conflicts with the closed-network rule for production (Q4).

**Headers**

| Header | Value |
| --- | --- |
| `Accept` | `application/json`. Send it anyway; the backend now forces JSON on every `/api/*` route |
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
| 409 | Conflict, e.g. an exact duplicate patient | `ApiError` kind `conflict`. Pointers such as `existing_patient_id` are in `fieldErrors` |
| 422 | Validation | Inline field errors from `errors` |
| 429 | Rate limited (login: 5/min per email + IP; API: 120/min per user) | "Slow down, try again" message. Don't auto-retry in a loop |
| 5xx | Server error | Generic error with the request ID |
| HTML instead of JSON | The request reached the app's own web server, not the API (`VITE_API_BASE_URL` wrong or unset) | `ApiError` kind `not_api`: "not connected to the hospital server, tell IT". See [deployment.md](deployment.md) |

**IDs.** Records are addressed by ULID (`"id": "01jd..."`, 26 lowercase characters), never by a numeric id. Roles are addressed by name (`/roles/doctor`). ULIDs are opaque, so they are fine in route params. Treat them as opaque strings: don't change their case or validate their format.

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

### Audit logs (`backend/docs/audit-logs.md`)

Append-only and read-only. Both endpoints need `audit_logs.view` (by default `super_admin` and `hospital_admin`).

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/audit-logs` | Newest first. 25 per page by default, max 100. Query: `user_id` (actor ULID), `event` (one or more, comma-separated or `event[]=`), `subject_type` + `subject_id` (sent together; `user` or `role`), `tag` (`auth`, `security`, `rbac`, `console`), `request_id`, `from` / `to` (dates, inclusive), `page`, `per_page` |
| GET | `/audit-logs/{id}` | A single entry |

Entry: `{ id, event, actor: { id, name, roles } | null, subject: { type, id }, old_values, new_values, tags[], ip_address, user_agent, request_id, method, url, created_at }`.

Events: `created`, `updated`, `deleted`, `restored`, `force_deleted`, `login`, `login_failed`, `logout`, `password_changed`, `status_changed`, `roles_changed`, `permissions_changed`, `viewed` (reserved).

- `actor` is `null` for system actions and for failed logins with an unknown email.
- `old_values` / `new_values` may hold an attempted email (`login_failed`) or a suspension reason. Later, once clinical models are audited, they may hold patient data. Treat entries as sensitive: never log them or put them in URLs.
- There are no write endpoints. `POST`, `PUT` and `DELETE` return `405`.

---

### Clinical and booking modules (live since backend `dd3c4fd` / `2b2370d`)

The backend docs are the detailed reference. This table lists what the front end needs to know.

| Area | Endpoints | Backend doc | Notes for the front end |
| --- | --- | --- | --- |
| **Patients** (front-end screens built, see [features.md](features.md)). Since `082db88`: `identification` `{type, number}` (national_id, birth_certificate, alien_id, refugee_id, passport), `nationality`, `county`, `sub_county`, `occupation`, `marital_status`, `registration_status`, `registered_at`, `coverages`. `POST /patients` now creates **provisional** records unless `complete_registration: true` | `GET/POST /patients`, `GET/PATCH/DELETE /patients/{id}`, `GET/PATCH /me/patient` | `patients.md` | Hospital number `patient_no` is **`GNH-000123`** (not `PT-` as in CLAUDE.md, Q15). Search with `q` (name, phone in any format, `patient_no`, exact national ID). Phones are **Kenyan mobiles**, stored as `2547XXXXXXXX`. **Duplicate guard:** the same first name + phone + DOB returns **409**, with `errors.existing_patient_id` / `existing_patient_no`; offer "open existing record". The check is **skipped when no date of birth is sent**, and edits are not checked. There is **no** same-name flag and **no** `possible_duplicates` yet (Q17). `q` matches **one field at a time**, so a full name like "Wanjiku Kamau" finds nothing; search by first name, last name, phone or number (Q18). Search terms go in the query string (Q19). History: `/audit-logs?subject_type=patient&subject_id={id}` |
| **Registration and SHA** (screens built, see [features.md](features.md)) | `GET /registration/queue`, `POST /registration/search`, `POST /registration/sha/consent`, `POST /registration/sha/verify`, `POST /patients/{id}/register`, `POST /patients/{id}/merge` | `registration.md`, `sha-mock.md` | Patients are `provisional` (from bookings) or `registered`. **Check-in is blocked until registered**, and appointments list `register` in `allowed_actions`. Search is a **POST** (scores 50–100 with reasons). SHA: consent sends an OTP to the member's phone. 404 = not on SHA, 503 = unavailable, and an ID already on file returns `existing_patient`. Verify returns member details (nothing saved). Register `method` is `sha` (identity from SHA) or `manual` (KYC; ID needed from age 18). A register 409 (ID on another record) has **no** record pointer (B17). Merge: provisional only, staff-confirmed |
| **Triage and vital signs** (screens built, see [features.md](features.md)) | `GET /triage/queue?department=`, `POST/GET /visits/{id}/vitals`, `POST /visits/{id}/triage`, `GET /patients/{id}/vitals`, `GET /appointments/doctor-queue` | `triage.md` | Backend `ca36dbb`–`89025b6`. Vitals are append-only and scored (early-warning score) to **suggest** a priority. The nurse confirms or overrides it with a reason (staff decide). **The doctor can't start until triage is done** (422). Appointments list `record_vitals` until then, then `start`. Visits list `record_vitals` and `complete_triage`. Permissions `vitals.record/view`, `triage.perform/view`. Override needs `override_reason` (422 otherwise). The queue returns visits with `triage` and `latest_vitals` |
| **Consultations and AI notes** (doctor queue and consultation built, see [features.md](features.md) → Doctor queue and consultation) | `GET /consultations/active`, `GET /consultations/{id}`, `GET /appointments/{id}/consultation`, `POST /consultations/{id}/consent`, `POST /consultations/{id}/audio` (streaming, 240/min), `/transcript`, `/pause`, `/resume`, `/stop`, `/draft`, `PATCH /consultations/{id}/notes`, `POST /consultations/{id}/sign`, `GET /patients/{id}/consultations` | `consultations.md` | Backend `5f3d413`–`8c5c9cd`. Starting a consultation opens a session. The mobile "Take Notes" app records with **patient consent**. Audio goes to **Azure Speech** (deleted after transcription) and **Claude** drafts notes. **Only notes the doctor signs join the record** (staff decide). Outside processors: see T1. No web screen yet |
| **Laboratory** (worklist, order page, patient-record section built, see [features.md](features.md)) | `GET /lab-tests`, `POST /visits/{id}/lab-orders`, `GET /lab-orders` (worklist, STAT first), `GET /lab-orders/{id}`, `POST /lab-orders/{id}/collect` (assigns specimen labels `LAB-000123-1`), `POST /lab-order-items/{id}/results`, `POST /lab-orders/{id}/cancel`, `GET /visits/{id}/lab-orders`, `GET /patients/{id}/lab-orders`, `POST /lab/scan` (wristband check) | `lab.md` | Backend `8f0c9e5`, wristband scan `600859a` (`POST /lab/scan` with optional `lab_order_id` gives match or mismatch; collection can require a scan via `lab.require_wristband_scan_for_collection`). Results are flagged against reference ranges, with critical values. Specimen labels are printed as QR with `QrLabelSheet`. Order `status`: `ordered`, `sample_collected`, `in_progress`, `completed`, `cancelled` (**differs from the CLAUDE.md lab list**, B20). Item `status`: `pending`, `collected`, `resulted`, `cancelled`. `allowed_actions`: `collect`, `record_results`, `cancel`. Result `flag`: `normal`, `low`, `high`, `critical_low`, `critical_high`, `abnormal`. `GET /lab-tests` parameters have `value_type` `numeric` \| `choice` (with `choices`) \| `text`. A collect refused by the card check is a 422 **without** field errors |
| **Visits** (admission and checkout built, see [features.md](features.md) → Checkout, Admission) | `GET/POST /visits`, `GET/PATCH /visits/{id}`, `POST /visits/{id}/checkout`, `GET /patients/{id}/visits` | `visits.md` | A patient's time in hospital: `type` is `outpatient`, `inpatient` or `emergency`, and `status` is `active` or `checked_out`. Number `V-000123`. At most one active visit per patient (opening another returns the existing one, 200). Appointment check-in opens an outpatient visit automatically. Has `allowed_actions`. Checkout releases tags. Clinical steps (triage, orders…) are not modelled yet (Q16) |
| **Patient tags (QR / RFID)** (scan, link, inventory and printing built, see [features.md](features.md)) | `GET/POST /tags`, `GET/PATCH /tags/{id}`, `POST /tags/batch`, `/tags/pair`, `/tags/scan`, `/tags/{id}/release\|lost\|retire` | `patient-tags.md` | **Inventory:** `GET /tags?status&label&q&per_page≤200` returns `meta.counts` per status. `GET /tags/{id}` adds `history` (patient, visit, assigned and released, by whom, `release_reason`: `checkout`, `manual`, `replaced`, `lost`, `retired`). `POST /tags/batch` `{ count 1–200, label? }` generates QR cards. `POST /tags` `{ rfid_uid?, label? }` registers one card (422 for a duplicate or bad chip number). `POST /tags/pair` takes `open_visit: true` to open an outpatient visit when the patient has none (`visits.open`): used for walk-ins and right after registration. Appointment check-in reuses an open visit. `qr_payload` equals `code` today; we print `qr_payload` as given. Wristband or card codes like `GNH-TAG-000123`. The QR holds **only the opaque code**, which satisfies CLAUDE.md rule 5. `POST /tags/scan` takes whatever a keyboard-wedge, QR or NFC reader produced (`value`, plus an optional `purpose` stored in the audit log) and returns patient, visit, today's appointments and `alerts`. Show `full_name` and `date_of_birth` prominently so staff can confirm two identifiers. A lost or retired tag returns a `danger` alert |
| **Departments and practitioners** (used by booking; admin setup built, see [features.md](features.md) → Clinic setup) | `/departments` (by `slug`), `/practitioners`, `/practitioners/{id}/schedules`, `/schedules/{id}`, `/schedule-exceptions`, `/availability` | `departments-schedules.md` | All times are Africa/Nairobi (`+03:00`). Weekdays `0 = Sunday`. Doctors manage their own hours (`schedules.manage_own`) |
| **Appointments** (reception board and appointment page built, see [features.md](features.md)) | `GET/POST /appointments`, `GET/PATCH /appointments/{id}`, `POST /appointments/{id}/{approve\|reject\|cancel\|reschedule\|check-in\|start\|complete\|no-show}`, `GET /appointments/board`, `GET /appointments/stats`, `/me/appointments…` | `appointments.md` | **Every appointment returns `allowed_actions`.** Render buttons from it. `channel` is `staff`, `walk_in`, `public_web`, `patient_app` or `ai_agent` (AI phone agent, backend `6f6e0e1`; filter `GET /appointments?channel=ai_agent`). Names: `approve`, `reject`, `reschedule`, `check_in` (path `check-in`), `start`, `complete`, `no_show` (path `no-show`), `cancel`, `collect_payment`, `waive_fee`. `status` is `{ value, label }`, with values `pending_payment`, `pending`, `approved`, `checked_in`, `in_progress`, `completed`, `cancelled`, `rejected`, `no_show`, `expired`. These **differ from the CLAUDE.md visit statuses** (Q16). Check-in assigns `queue_number`. The board gives each practitioner's live queue for a day. `reject` and `cancel` need a `reason`. Slot conflicts return **409** |
| **Fees and payments** (appointment fee panel and price rules built, see [features.md](features.md)) | `/appointment-fees`, `/appointment-fees/quote`, `POST /appointments/{id}/payments/{mpesa\|cash\|waive}`, `GET /payments`, `GET /payments/{id}`, `POST /payments/{id}/query` | `payments-mpesa.md` | M-Pesa STK push to the patient's phone. Cash takes an optional receipt number. Waive needs a `reason`. Check-in needs the fee paid or waived |
| **Pharmacy** (queue, counter and catalogue built, see [features.md](features.md) → Pharmacy) | `GET /prescriptions` (open queue), `GET /prescriptions/{id}`, `POST /prescriptions/{id}/charge\|dispense\|cancel`, `POST /visits/{id}/prescriptions`, `GET /visits/{id}/prescriptions`, `GET /consultations/{id}/prescription-draft`, `GET/POST /drugs`, `PATCH /drugs/{code}`, `POST /drugs/{code}/stock`, `GET /drugs/{code}/movements` | `pharmacy.md` | Buttons from `allowed_actions` (`charge`, `collect_payment`, `dispense`, `cancel`); a block shows `dispense_blocked_reason`. The dispensing plan (`items`: substitute `drug`, `quantity` 0 = not given, `note`) is sent only before a charge; after a charge the charged plan is dispensed. Stock errors come as `errors.items.N.quantity`. Charge returns the prescription plus `bill_id`. Settings group `pharmacy` (`billing_enabled`, `payment_timing`, `block_checkout_with_balance`) |
| **Billing** (bills, receipt and payment panel built, see [features.md](features.md) → Bills) | `GET /bills?status&q`, `GET /bills/{id}`, `GET /visits/{id}/bill` (404 = no charges), `POST /bills/{id}/payments/mpesa\|cash\|waive` | `billing.md` | One bill per visit; a payment always settles the whole balance; while an M-Pesa prompt is open the bill can't change (409). `allowed_actions`: `pay_mpesa`, `pay_cash`, `waive` (waive needs `reason` and `billing.allow_waivers`). Responses `{ payment, bill }` |
| **Reception checkout** (built, see [features.md](features.md) → Checkout) | `POST /visits/checkout/scan` `{ value, confirm?, reason? }` | `reception-checkout.md` | Preview (`confirm` false) returns `blockers` (`unpaid_bill` with `bill_id`), `warnings`, `checklist`, `can_checkout`; confirm releases every card. 404 unknown card, 422 blank, lost or retired card, or a blocker on confirm. Without a card: `GET /visits?status=active&q=` then `POST /visits/{id}/checkout` |
| **Settings** (screen built, see [features.md](features.md)) | `GET /settings`, `GET/PUT /settings/{group}`, `POST /settings/mpesa/test`, `POST /settings/mpesa/rotate-callback-token`, `POST /settings/ai/test-claude` → `{ connected, model }`, `POST /settings/ai/test-speech` → `{ connected, region }`, `GET\|POST\|DELETE /settings/ai-agent/token` (built: status `{ configured, created_at, last_used_at, expires_at, expired, account }`; POST `{ expires_in_days? 1–730 }` returns the `token` **once** plus `usage`; DELETE 404 when there's none; all need `settings.update`) | `settings.md` | Groups `hospital`, `appointments`, `registration`, `triage`, `visits`, `lab` (`require_wristband_scan_for_collection`), `ai` (view and update need `settings.update`; `notes_enabled`, `anthropic_api_key` 🔒, `claude_model`, `azure_speech_key` 🔒, `azure_speech_region`, `default_language`), `billing`, `mpesa`. AI test failures: 422 (key rejected or not configured), 503 (unreachable), 502 (other); the message is English text only. Secrets come back as `{ has_value, preview }`: leave them out to keep, `null` to clear. `GET /settings/{group}` returns a **form schema** and `can_update`. Secrets are encrypted |
| **Public booking** (patient site built, see [features.md](features.md) → Public booking site) | `GET /public/booking-config`, `/public/departments`, `/public/departments/{slug}/practitioners`, `/public/availability`, `/public/fees/quote`; `POST /public/appointments`, `/public/appointments/lookup`; 🔑 `GET /public/appointments/{reference}`, `POST …/cancel`, `…/reschedule`, `…/pay`, `GET …/payment-status` | `public-booking.md`, `payments-mpesa.md` › Public page payment flow | No sign-in: the client sends these `anonymous` (never the staff token, and a 401 never signs staff out). 🔑 = `X-Booking-Token` from booking or lookup, valid 30 min, kept in memory only. Rate limits 60/min, 10/min for writes (429). 503 = booking switched off. 409 = slot taken. `website` is a honeypot sent empty. The public booking has only the department **name**, so rescheduling matches the slug by name (B22) |

**New permissions** (backend `config/rbac.php`): `departments.view/manage`, `schedules.view/manage/manage_own`, `appointments.approve/check_in/start/complete/mark_no_show/reschedule/reschedule_own`, `payments.view/collect/waive`, `settings.manage_payments`. New permissions since `2b2370d`: `visits.view/open/update/checkout`, `tags.view/manage/assign/scan`. Audit log `subject_type` can now also be `patient`, `appointment`, `appointment_fee`, `payment`, `department`, `practitioner`, `practitioner_schedule`, `schedule_exception`, `permission`.

---

### Pass cards (proposal, 2026-11-29)

The front end's pass-card feature runs on the **patient tags** API today (see the Patient tags row above). Mapping:

| Pass-card concept | Built on |
| --- | --- |
| Identify a card (`GET /cards/{token}`) | `POST /tags/scan` `{ value, purpose }` (POST keeps the token out of URLs). A record opens **only** if `tag.status = assigned` **and** `patient` is returned |
| Link a card to a visit (`POST /cards/link`) | `POST /tags/pair` `{ value, patient_id }`, using the patient's active visit. The front end scans first and refuses to pair a card that is assigned, lost or retired |
| Replace (`POST /cards/{token}/replace`, reason) | `POST /tags/pair` `{ value: new, patient_id, replace: true }`, then void the old card: `POST /tags/{old}/lost` or `/retire` with `note` = reason |
| States `unassigned` / `active` / `void` | `available` / `assigned` / `lost`, `retired` |

**Proposed to the backend (team-requests B19).** These can't be built on `/tags`:

1. **`expired` state, terminal.** Today checkout releases a tag back to `available`, so a discharged patient's card can be paired again. The pass-card design needs cards that **expire at discharge and are never reused**, so an old card can't be mistaken for a current one. Proposal: a card type, or a setting, where checkout sets `status: expired` with `expired_at`, and `POST /tags/pair` refuses expired cards (422).
2. **Card number vs token.** Today `code` (printed) and `qr_payload` (QR) are the same string. For opaque QR tokens: a random `qr_payload` that differs from the printed `code`, with both accepted by `scan` and `pair`.
3. **`CardExpired` event** when a visit closes, e.g. a polling endpoint `GET /tags/changes?since=` or a server-sent events stream, so open screens can show the card as expired and prompt staff to collect it.
4. **Identity confirmation log:** `POST /tags/scan/{scan_id}/confirm` `{ confirmed: true|false }`, so "staff confirmed name and DOB with the patient" is audited with the scan. Today the scan itself is audited (`viewed`, with `purpose`), but the confirmation isn't.

## Proposed (not built yet)

Nothing below exists in the backend. Each entry lists only what `CLAUDE.md` already requires. Field names are open until the backend owner confirms them. Track each one in [open-questions.md](open-questions.md).

| # | Area | What the UI needs | Notes from CLAUDE.md |
| --- | --- | --- | --- |
| P1 | ~~Patients~~ **Live** (see above). Still missing: same-name flag | Create, read, update and search patients. A permanent patient number (`PT-000123`) | Search by name must return same-name patients separately. Patients are currently only `users` with role `patient` (Q3) |
| P2 | Possible duplicates | `possible_duplicates` on patient search, registration and SHA lookup. A way to **link** records and record who confirmed | Flag, never merge. No merge endpoint |
| P3 | Name alert | A flag on the patient for the banner and ward lists | Visible at a glance |
| P4 | Visits and queue: **partly live** as appointments (`allowed_actions`, `queue_number`, board). Visits (`active` / `checked_out`) are live since `5c23712`. Clinical visit statuses (triage, orders, results, dispensing) not yet (Q16) | Visit with `status` (values in CLAUDE.md), queue token (`C-014`), `allowed_actions[]` | Never hard-code transitions. The UI only offers `allowed_actions` |
| P5 | SHA lookup | Takes an ID type and number. Returns a state: found, not found, ineligible or unavailable. Returns prefill fields with their source, plus `possible_duplicates` | Backend calls SHA. A failure never blocks registration ("unverified") |
| P6 | Terminology | Searchable diagnosis and medicine pickers that return a code and a label | Store the code with the entry |
| P7 | DHA records | Read-only prior records with source and date. A separate audited "import item" action | Never merged automatically |
| P8 | Vitals and notes | Scoped to visits assigned to or covered by the doctor. `403` otherwise | Matches the `_own` permission pattern? (Q2) |
| P9 | Lab, imaging | Lab order steps (values in CLAUDE.md) and `allowed_actions` | `lab_orders.*` permissions exist, endpoints don't |
| P10 | Theatre, inventory, shift cover | Theatre steps (values in CLAUDE.md). Cover suggestions are proposals that staff confirm | `supervisor` role proposed in [backend-rbac-proposal.md](backend-rbac-proposal.md) |
| P11 | ~~Audit logs~~ | **Live since `a5113cc`.** See [Audit logs](#audit-logs-backenddocsaudit-logsmd) above | Front-end screen built (`/admin/audit-logs`, see [features.md](features.md)) |
| P12 | Confirmation audit | Every automated proposal (duplicate, drafted note, cover) records the confirming user | Probably a field on each confirm action (Q7) |
