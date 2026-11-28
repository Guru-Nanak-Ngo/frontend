# Open Questions

Questions for the backend owner or the team. Each one blocks or shapes front-end work. When a question is answered, write the answer and the date under it, then update the doc it affects.

Raised 2026-11-28, after reviewing the backend at commit `45c5dad`.

| # | Question | Owner | Blocks |
| --- | --- | --- | --- |
| Q1 | **Which role list is canonical?** CLAUDE.md has 7 roles (`front_office`, `nurse`, `doctor`, `lab_tech`, `pharmacy`, `supervisor`, `admin`). The backend has 9 (`super_admin`, `hospital_admin`, `doctor`, `nurse`, `receptionist`, `pharmacist`, `lab_technician`, `accountant`, `patient`). There is no `supervisor` role, and the backend adds `accountant` and `patient`. See [roles.md](roles.md) | Team + backend | Navigation, role-specific screens |
| Q2 | How will "doctor sees only assigned or covered visits" be enforced? A new `_own`-style permission, a policy, or a cover table? | Backend | Doctor, nurse screens |
| Q3 | Will patients get their own resource (`/patients`, with a `PT-` number) separate from `users` with role `patient`? Today the seeder creates patients as user accounts | Backend | Registration, search, duplicate flagging |
| Q4 | Deployment shape on the closed network: will the front end be served from the same origin as the API (reverse proxy `/api` → backend), or from a separate host using CORS? This decides `VITE_API_BASE_URL` and whether we need a Vite dev proxy | Team | Env config |
| Q5 | Backend docs say they serve a **React** web app. This front end is **Vue 3**. Please update the backend docs so new people aren't confused | Backend | None (docs only) |
| Q6 | Server `message` strings are English only. Should the API return a stable error `code` so the UI can translate errors into Kiswahili? | Backend | i18n of errors |
| Q7 | How do we record "who confirmed" for automated proposals (duplicate link, drafted note, cover suggestion)? Is it implied by the token's user plus the audit log, or an explicit field? | Backend | P2, P10, P12 |
| Q8 | `backend/docs/README.md` links `audit-logs.md`, which doesn't exist yet. When is the audit log API coming? | Backend | Admin audit screen |
| Q9 | Contracts for P1–P12 in [api-contract.md](api-contract.md) (patients, visits, SHA lookup, terminology, DHA records, lab, theatre) | Backend | Every clinical module |

## Front-end follow-ups found during review

These are front-end tasks, not backend questions. Each needs an owner before work starts.

| # | Task | Owner |
| --- | --- | --- |
| F1 | `src/api/client.ts` sends cookies (`credentials: 'include'`), but the backend uses **Bearer tokens**. Add an `Authorization` header from the auth store, and drop `credentials: 'include'` (backend CORS has `supports_credentials: false`) | unassigned |
| F2 | The API client returns the raw body. Unwrap the `{ success, data, meta, errors }` envelope, and return `meta.pagination` for lists | unassigned |
| F3 | `422` maps to the generic `client` error. Surface `errors` for form fields, add a `rate_limited` kind for `429`, and capture the `X-Request-Id` header for error screens | unassigned |
| F4 | Set the default `VITE_API_BASE_URL`, or add a Vite dev proxy, to match `/api/v1` (depends on Q4) | unassigned |
| F5 | Auth store: login, `/auth/me` on start, token in memory + `sessionStorage`, 401 → login, logout | unassigned |
