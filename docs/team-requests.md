# Requests to Other Teams

**From:** front end · **Updated:** 2026-11-29
**Checked against:** backend `6f6e0e1`, mobile `e7cd85e` (`feat/auth` `b2a7fa1`), voice-agent `053df15`

**Summary for everyone:** [status.md](status.md). **Update 2026-11-29:** the backend shipped patients, departments and schedules, appointments (with `allowed_actions` and queue numbers), payments (M-Pesa, cash, waive) and settings. Thank you. The front end is now building screens on them (see [api-contract.md](api-contract.md)). Remaining requests are below.

Each item says what is needed, why, and where the details are. **Field names in proposals are suggestions.** The owning team decides the final shape and documents it in their repo.

**How to respond:** when you decide or ship something, tell the front end (or open a PR that edits this repo's docs). Then:
- mark the item **Done** here, with the date and commit;
- move the endpoint from **Proposed** to **Live** in [api-contract.md](api-contract.md);
- answer the matching question in [open-questions.md](open-questions.md).

---

## Backend team

In priority order. Items 1–4 unblock the headline feature.

| # | Request | Why the front end needs it | Details | Status |
| --- | --- | --- | --- | --- |
| B1 | **Patients as their own resource** (`/patients`), separate from login `users`, with a permanent patient number (`PT-000123`) and search. Agree **one** shape with the voice-agent team | Registration, patient search and every clinical screen. Today patients exist only as `users` with the `patient` role | Q3, Q11 · [api-contract.md](api-contract.md) P1. The voice-agent's proposal (`voice-agent/docs/backend-requirements.md`: `name`, `phone`, `date_of_birth`, `gender`, `preferred_language` `en`/`sw`, `voice_calls_consent`) is a good starting point | **Done** 2026-11-29 (`c6125e0`): `/patients`, hospital number `GNH-`. See Q15 for the number format |
| B2 | **Possible duplicates and record links.** Return `possible_duplicates` on search, registration and SHA lookup. Add an endpoint to **link** two records that saves who confirmed. **No merge endpoint** | "Right patient, right record": flag, never merge (CLAUDE.md rule 3), and staff confirm (rule 2) | P2, P12, Q7 | **Done** (`8f9efdf`): scored matches via `POST /registration/search` and staff-confirmed merge of provisional records. The front end uses both |
| B3 | **Name alert flag** on a patient | Banner and ward lists must show same-name risk at a glance | P3 | Open |
| B4 | **SHA lookup endpoint.** The backend calls SHA and returns one of: found, not found, ineligible, unavailable. Returns prefill fields with their source, plus `possible_duplicates` | Registration "SHA lookup" button. A slow or failed lookup must never block registration | P5 | **Done (mock)** (`1669304`): SHA consent OTP and verify, with a deterministic mock. The real SHA/HIE driver is still needed before go-live |
| B5 | **Visits and queue** with `status` (values in CLAUDE.md), queue token (`C-014`) and `allowed_actions[]` | Front office, nurse and doctor queues. The UI never hard-codes transitions; it only offers `allowed_actions` | P4. The status labels and `ProgressStepper` are already built | **Partly done:** appointments (`3be86e7`) and visits with check-in/checkout (`5c23712`), both with `allowed_actions`. Still needed: clinical visit steps (Q16) |
| B6 | **Apply the RBAC proposal:** the `supervisor` role, new modules (`visits`, `vitals`, `patient_links`, `imaging`, `theatre`, `inventory`, `shifts`), and a `supervisor@gurunanak.test` demo login | The agreed ten roles. Supervisor screens. Permissions for the new modules | [backend-rbac-proposal.md](backend-rbac-proposal.md) (copy-ready `config/rbac.php` snippets and tests) | Open. Backend `dd3c4fd` added appointment, schedule and payment permissions, but no `supervisor` role yet |
| B7 | **Doctor scope:** vitals, notes and records only for visits assigned to or covered by the doctor, otherwise `403` | CLAUDE.md access rule | Q2, P8 | Open |
| B8 | **Role edit check:** `PUT /roles/{name}/permissions` refuses a save unless the editor holds **every** permission in the list, even ones the role already had. Suggest checking only **added** permissions | A `hospital_admin` can't even re-save the `nurse` role unchanged (403) | Q14 | Open |
| B9 | **Fix the TLS certificate** on `nanak-api.techlup.co.ke`. It serves a certificate for `accounting.techlup.co.ke` | Browsers refuse every API call to the hosted backend | [deployment.md](deployment.md) | **Done** (checked 2026-11-29): the certificate now matches `nanak-api.techlup.co.ke` |
| B10 | **CORS for the deployed front end:** add its origin to `FRONTEND_URL` / `CORS_ALLOWED_ORIGINS`. Or agree a same-origin reverse proxy | The deployed app (`Procfile` → `serve`) doesn't proxy `/api` | Q4 · [deployment.md](deployment.md) | **No longer needed** (2026-11-29): the front end now forwards `/api` through its own server (`server.mjs`), so browsers never call the API cross-origin. Optional tidy-up: drop `localhost:5173`-only assumptions in backend docs |
| B11 | **Stable error `code`** in error responses (alongside `message`) | `message` is English only. Kiswahili users see English validation text | Q6 | Open |
| B12 | **Terminology search** (diagnoses, medicines) returning code and label. **DHA records** read-only, plus an audited "import item" action | Diagnosis and prescription pickers. The DHA panel on the patient summary | P6, P7 | Open (after B1–B5) |
| B13 | **Docs:** `backend/docs/README.md` says the web app is React; it's **Vue 3** | Avoid confusion for new developers | Q5 | Open (still says React in `dd3c4fd`) |
| B14 | **Patient search fixes:** match full names across first and last name (Q18). Offer a search that keeps names and phones out of URLs, e.g. `POST /patients/search` (Q19) | Staff type full names at reception. CLAUDE.md rule 6 (no patient data in URLs or logs) | Q18, Q19 | Partly done: registration search is a POST. The general `/patients?q=` still can't match full names (Q18) and puts terms in the URL (Q19) |
| B15 | **Allergies and name alert on the patient** (or a summary endpoint) | CLAUDE.md: every clinical screen's `PatientBanner` shows allergies and the name alert. The patient object has neither | P3, B3 | Open |
| B16 | **Demo data on public servers:** since `455c7e7` every deploy seeds test data and **resets demo logins to the password `password`, production included**, until `SEED_DEMO_DATA=false`. On the public hosted API, that means anyone can sign in as `super.admin@gurunanak.test`. Set `SEED_DEMO_DATA=false` (or keep demo data only on a non-public staging server) before any real patient data, and confirm no real data is ever entered on a server with demo logins | Security: known admin credentials on an internet-facing server. CLAUDE.md rule 7 (no secrets) and patient privacy | backend `docs/README.md` → Seed data · [deployment.md](deployment.md) | Open, **confirmed live 2026-11-29**: demo login `receptionist@gurunanak.test` / `password` works on the production API. Urgent before any real data |
| B17 | **Register 409 pointer:** when `POST /patients/{id}/register` fails because another record has the ID, include `errors.existing_patient_id` / `existing_patient_no` (as `POST /patients` already does) | Today the front end has to re-run the search by ID to find the record to merge into | `registration.md` | Open |
| B18 | **Seed data still Indian:** demo patient `GNH-000001` (and `patient@gurunanak.test`) has phone `+919800000009`, which isn't a valid Kenyan number, so it shows unformatted and can't receive M-Pesa or SHA codes | Kenya localisation (Q10) and realistic test data | `DemoUserSeeder` | Open |
| B19 | **Pass cards that expire:** (1) a terminal `expired` state set at visit checkout, never paired again; (2) an opaque QR token separate from the printed card number; (3) a `CardExpired` signal (polling or SSE) when a visit closes; (4) an endpoint to log the staff identity confirmation after a scan | The pass-card design: an old card must never be mistaken for a current one, and staff must confirm identity before acting. The front end runs on `/tags` today, but can't show "expired" or log the confirmation | [api-contract.md](api-contract.md) → Pass cards | Open |
| B20 | **Lab steps and results inbox:** (1) the CLAUDE.md lab steps the backend lacks: payment cleared before collection, **received** in the lab, **verified** by a second person, **released** to the doctor, and a **rejected** sample with a reason; (2) `GET /lab-orders?ordered_by=me` (or a results inbox) and an "unseen results" marker for doctors; (3) a **critical-result notification** to the ordering doctor, with who was told and when (audited) | CLAUDE.md lab workflow and patient safety: today results reach the doctor unverified, and a critical value relies on the lab phoning the doctor | [features.md](features.md) → Laboratory · Q23 | Open |
| B21 | **APIs the agreed patient flow needs** (flow brief of 2026-11-29): consult fee marked **SHA-covered** and a **receipt** (print or PDF); doctor queue **Call next**; closing a consultation with a **saved draft plus a reason** (today it must be signed); vitals visible **only to the assigned or covering doctor** (today anyone with `vitals.view`); **diagnosis and medicine pickers** (coded), **DHA records**; **imaging** orders; **prescriptions and pharmacy dispensing** (partial allowed); a **release checklist** (unpaid items, pending dispensing, open orders, supervisor waiver with reason) that **expires the card** (B19); **admission requests** (requested, accepted with bed, declined with reason), **ward** notes and rounds, **theatre** steps, **discharge summary** | The front end can't build these screens without inventing fields | Q22 | Open |
| B22 | **Public booking tidy-ups:** (1) add the department `slug` (and practitioner id) to the public appointment, so **Change date or time** doesn't have to match the clinic by name; (2) consider taking the reference in the body (e.g. `POST /public/appointments/view`) rather than the path, so it stays out of access logs; (3) a stable error `code` on public errors (B11), because patients reading Kiswahili see the English server text for rule refusals | Public booking site (`/my-booking`). CLAUDE.md rule 6 | [features.md](features.md) → Public booking site · `public-booking.md` | Open |

## Voice-agent team

| # | Request | Why | Details | Status |
| --- | --- | --- | --- | --- |
| V1 | **Agree one patients and appointments contract with the backend** (with B1). Align appointment statuses with the visit statuses in CLAUDE.md, or document how they map | Web, mobile and voice must read and write the same patient record | Q11 | **Done** (voice-agent `a49399f`): Vinita uses the real `/patients`, `/availability` and `/appointments` endpoints |
| V2 | **Keep a keyword-based emergency check as a backup** to the Gemini triage | Since `9fff411` the keyword list is gone. If the Gemini check times out or fails, the call carries on with **no** emergency check | voice-agent `src/voice_agent/safety/triage.py` | Open |
| V3 | **`voice_agent` service role:** confirm it with the backend (B6) | The web app already treats it like `patient`: it can never sign in | Q12 | **Done:** the backend built `ai_agent` instead (`6f6e0e1`); the web app blocks both from signing in |
| V4 | **Live console privacy:** the new console (`889c910`, `54c3cf5`) shows patient speech and transcripts in a browser, protected only by the agent API key. Keep `CONSOLE_ENABLED=false` on production, or restrict it to the hospital network or VPN, and record who can open it | Patient speech is health data (Kenya Data Protection Act, T1) | voice-agent README → Console | Open |
| V5 | **Where the token lives:** your `backend-requirements.md` says "Settings → AI agent". In the web app it is **Settings → Appointments → AI phone booking agent: access token** (generate with expiry, rotate, revoke; shown once). Put it in the agent's `.env` as `BACKEND_TOKEN` | So ops can find it | [features.md](features.md) → Settings | Open (docs only) |
| V6 | **Discharge follow-ups send patient data to Pingram** (email and SMS, `ddda3ea`), another outside processor. Include it in the T1 sign-off. SMS to Kenya fails on Pingram (`21612`), so a Kenyan SMS provider is needed; prefer one that keeps data in Kenya | CLAUDE.md rule 4 (closed network) and the Data Protection Act | T1 · voice-agent `docs/followups.md` | Open |

## Whole team / project leads

| # | Decision | Why | Details | Status |
| --- | --- | --- | --- | --- |
| T1 | **Outside processors and the closed network.** Call audio goes to ElevenLabs, transcripts go to Google Gemini, and discharge follow-up emails and SMS go through **Pingram** (V6); since backend `5f3d413` consultation audio also goes to **Azure Speech** and transcripts to **Claude** for drafted notes. All are outside Kenya. Does the closed-network rule cover the whole system? Who signs off under the Data Protection Act 2019 (consent, cross-border transfer, ODPC)? | CLAUDE.md rule 4 and patient privacy | Q13 | Open |
| T2 | **Production setup:** the public hosted API, or the hospital's closed network with a reverse proxy? | Decides `VITE_API_BASE_URL`, CORS and how the system is hosted | Q4 · [deployment.md](deployment.md) | Open |
| T3 | **Approve the brand:** the hospital logo and colours taken from gurunanakhospital.co.ke | CLAUDE.md treats brand as a placeholder until confirmed | [features.md](features.md) → Branding | Open |
| T4 | **Kiswahili review** of UI text, especially role names and clinical status labels (`src/i18n/sw.json`) | Written by the front end, not by a native clinical speaker | `src/i18n/sw.json` | Open |
| T5 | **Review and merge the front-end PRs, in order:** `auth-login` → `admin-users` → `admin-audit-logs` → `account-settings` → `admin-roles` → `ui-brand-landing` → `deploy-procfile` → `status-stepper`. Or merge `feature/status-stepper` alone, since it contains all of them | `main` only has the scaffold. The docs and the ten-role `CLAUDE.md` are not on `main` yet | GitHub `Guru-Nanak-Ngo/frontend` | Open |
| T6 | **Mobile app scope** (Q21): the mobile `feat/auth` branch is a receptionist front-desk app that scans patient QR tags, not the patient self-service app CLAUDE.md describes. Decide its scope next to the web reception, and keep both on the same scan and identity-confirmation rules (confirm name and DOB; never open a record from a lost, retired or unlinked card). Suggestion for the mobile team: allow sign-in by **permission** (`tags.scan`) rather than role names, as the web app does | Avoid two front desks with different rules | Q21 | Open |

---

## Already done (for reference)

| Item | Resolved by |
| --- | --- |
| Patient registry (was Q3, B1) | backend `c6125e0` |
| Duplicate matching and confirmed merge (was B2, Q17) | backend `8f9efdf` |
| SHA lookup with OTP, mock (was B4) | backend `1669304` |
| QR / RFID wristbands with opaque codes (CLAUDE.md rule 5) | backend `84097b6` |
| Visits, check-in to checkout | backend `5c23712` |
| Departments, schedules, availability, appointments, payments, settings | backend `786d73b` … `dd3c4fd` |
| Audit log API (was Q8 / P11) | backend `a5113cc`. The front-end screen is built |
| Voice agent targets Kenya, not India (was Q10) | voice-agent `299a53d` |
| One role list for the project (was Q1) | Front end adopted ten roles (backend keys plus `supervisor`), pending B6 |
