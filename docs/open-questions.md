# Open Questions

Questions for the backend owner or the team. For the same items as an action list per team, see [team-requests.md](team-requests.md). Each one blocks or shapes front-end work. When a question is answered, write the answer and the date under it, then update the doc it affects.

Raised 2026-11-28, after reviewing the backend at commit `45c5dad`. Re-checked against backend `dd3c4fd`, mobile `e7cd85e` and voice-agent `0703a0e` (2026-11-29).

| # | Question | Owner | Blocks |
| --- | --- | --- | --- |
| Q1 | ~~Which role list is canonical?~~ **Decided 2026-11-28:** ten roles, using the backend keys plus a new `supervisor` role. See [roles.md](roles.md). **Next:** the backend applies [backend-rbac-proposal.md](backend-rbac-proposal.md) | Backend | `supervisor` screens (until applied) |
| Q2 | How will "doctor sees only assigned or covered visits" be enforced? A new `_own`-style permission, a policy, or a cover table? | Backend | Doctor, nurse screens |
| Q3 | ~~Will patients get their own resource?~~ **Answered 2026-11-29:** yes, `/patients` (backend `c6125e0`), separate from login users, with hospital number `GNH-000123`. A patient-app user's account is linked to their record (`/me/patient`) | Backend | None |
| Q4 | Deployment shape on the closed network: will the front end be served from the same origin as the API (reverse proxy `/api` → backend), or from a separate host using CORS? **Update:** the backend docs now list a hosted API at `https://nanak-api.techlup.co.ke`, on the public internet. Is that for development only, or the intended production setup? CLAUDE.md requires a closed network | Team | Env config, production setup |
| Q5 | Backend docs say they serve a **React** web app. This front end is **Vue 3**. Please update the backend docs so new people aren't confused | Backend | None (docs only) |
| Q6 | Server `message` strings are English only. Should the API return a stable error `code` so the UI can translate errors into Kiswahili? | Backend | i18n of errors |
| Q7 | How do we record "who confirmed" for automated proposals (duplicate link, drafted note, cover suggestion)? Is it implied by the token's user plus the audit log, or an explicit field? | Backend | P2, P10, P12 |
| Q8 | ~~When is the audit log API coming?~~ **Answered 2026-11-28:** live in backend `a5113cc` (`/audit-logs`). See [api-contract.md](api-contract.md) | Backend | None |
| Q9 | Contracts for P1–P12 in [api-contract.md](api-contract.md) (patients, visits, SHA lookup, terminology, DHA records, lab, theatre) | Backend | Every clinical module |
| Q10 | ~~Does the voice agent target India or Nairobi?~~ **Answered 2026-11-28:** voice-agent `299a53d` localised to Kenya: `+254` numbers, EAT (UTC+3), English and Kiswahili (`en`/`sw`), 999/112 emergency message, Kenya's Data Protection Act 2019 and the ODPC. The "Vinita" persona remains | Team + voice-agent | None |
| Q11 | The voice agent proposes its own `/patients` shape (`name`, `phone`, `date_of_birth`, `gender`, `preferred_language`, `voice_calls_consent`) and an appointment `status` list (`booked`, `checked_in`, `completed`, `cancelled`, `no_show`) that differs from our visit statuses. Can the backend agree **one** patients and appointments contract for web, mobile and voice? | Backend + voice-agent | P1, P4 |
| Q12 | The voice agent proposes an 11th role, `voice_agent` (service account). The web app treats it like `patient`: it can never sign in. Is that right? | Backend + voice-agent | None (handled) |
| Q13 | Since `df11099`, the voice agent sends patient call audio to **ElevenLabs** (cloud speech-to-text and text-to-speech) and, since `9fff411`, transcripts to **Google Gemini** (conversation and an emergency check on every patient sentence), and names the public hosted API as production. CLAUDE.md says closed network, with no runtime calls to outside services. Does the closed-network rule cover the whole system or only the web front end? If outside processors are allowed, who approves them under the Data Protection Act (consent, data residency, zero retention)? | Team | Production setup, privacy sign-off |
| Q14 | `PUT /roles/{name}/permissions` refuses the save unless the editor holds **every** permission in the new list, including ones the role already had. So a `hospital_admin` can't even re-save the `nurse` role unchanged (403, checked against backend `383ed6c`), because it lacks `medical_records.create`. Should the check cover only **added** permissions? The UI currently explains the block and lets the admin remove those permissions | Backend | Role editing by hospital admins |
| Q15 | CLAUDE.md says the permanent patient number looks like `PT-000123`. The backend issues **`GNH-000123`**. Update CLAUDE.md to match the backend? | Team | Docs, patient banner |
| Q16 | CLAUDE.md lists **visit** statuses (`booked` → `registered` → `fee_cleared` → `triage_done` → `queued` → … → `closed`). The backend has **appointment** statuses (`pending_payment`, `pending`, `approved`, `checked_in`, `in_progress`, `completed`, `cancelled`, `rejected`, `no_show`, `expired`). Is an appointment the visit, with clinical steps (triage, orders, results, prescribing, dispensing) to be added later, or will a separate visit resource follow? The front end shows the backend's statuses as given and won't map them by guesswork | Backend + team | Queue and clinical screens, `ProgressStepper` for visits |
| Q17 | The duplicate guard only blocks an **exact** first name + phone + DOB match (409). Patients with the same or similar name but different details aren't flagged, which is the headline "right patient, right record" problem. Will search or registration return `possible_duplicates` and a name-alert flag (team-requests B2/B3)? | Backend | Duplicate warnings, name alert in banner and lists |

## Front-end follow-ups found during review

| # | Task | Status |
| --- | --- | --- |
| F1 | API client sends `Authorization: Bearer`, no cookies | Done 2026-11-28 (`feature/auth-login`) |
| F2 | API client unwraps the `{ success, data, meta, errors }` envelope and returns `meta.pagination` | Done 2026-11-28 |
| F3 | `422` → `validation` with `fieldErrors`, `429` → `rate_limited`, `X-Request-Id` captured on errors | Done 2026-11-28 |
| F4 | Default `VITE_API_BASE_URL=/api/v1` plus a Vite dev proxy (`DEV_API_TARGET`). Assumes same-origin in production (Q4 still open) | Done 2026-11-28 |
| F5 | Auth store (memory + `sessionStorage`), `/auth/me` on start, 401 → login, logout, login screen, permission-based route guard | Done 2026-11-28 |
