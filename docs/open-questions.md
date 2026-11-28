# Open Questions

Questions for the backend owner or the team. Each one blocks or shapes front-end work. When a question is answered, write the answer and the date under it, then update the doc it affects.

Raised 2026-11-28, after reviewing the backend at commit `45c5dad`.

| # | Question | Owner | Blocks |
| --- | --- | --- | --- |
| Q1 | ~~Which role list is canonical?~~ **Decided 2026-11-28:** ten roles, using the backend keys plus a new `supervisor` role. See [roles.md](roles.md). **Next:** the backend applies [backend-rbac-proposal.md](backend-rbac-proposal.md) | Backend | `supervisor` screens (until applied) |
| Q2 | How will "doctor sees only assigned or covered visits" be enforced? A new `_own`-style permission, a policy, or a cover table? | Backend | Doctor, nurse screens |
| Q3 | Will patients get their own resource (`/patients`, with a `PT-` number) separate from `users` with role `patient`? Today the seeder creates patients as user accounts | Backend | Registration, search, duplicate flagging |
| Q4 | Deployment shape on the closed network: will the front end be served from the same origin as the API (reverse proxy `/api` → backend), or from a separate host using CORS? This decides `VITE_API_BASE_URL` and whether we need a Vite dev proxy | Team | Env config |
| Q5 | Backend docs say they serve a **React** web app. This front end is **Vue 3**. Please update the backend docs so new people aren't confused | Backend | None (docs only) |
| Q6 | Server `message` strings are English only. Should the API return a stable error `code` so the UI can translate errors into Kiswahili? | Backend | i18n of errors |
| Q7 | How do we record "who confirmed" for automated proposals (duplicate link, drafted note, cover suggestion)? Is it implied by the token's user plus the audit log, or an explicit field? | Backend | P2, P10, P12 |
| Q8 | `backend/docs/README.md` links `audit-logs.md`, which doesn't exist yet. When is the audit log API coming? | Backend | Admin audit screen |
| Q9 | Contracts for P1–P12 in [api-contract.md](api-contract.md) (patients, visits, SHA lookup, terminology, DHA records, lab, theatre) | Backend | Every clinical module |

## Front-end follow-ups found during review

| # | Task | Status |
| --- | --- | --- |
| F1 | API client sends `Authorization: Bearer`, no cookies | Done 2026-11-28 (`feature/auth-login`) |
| F2 | API client unwraps the `{ success, data, meta, errors }` envelope and returns `meta.pagination` | Done 2026-11-28 |
| F3 | `422` → `validation` with `fieldErrors`, `429` → `rate_limited`, `X-Request-Id` captured on errors | Done 2026-11-28 |
| F4 | Default `VITE_API_BASE_URL=/api/v1` plus a Vite dev proxy (`DEV_API_TARGET`). Assumes same-origin in production (Q4 still open) | Done 2026-11-28 |
| F5 | Auth store (memory + `sessionStorage`), `/auth/me` on start, 401 → login, logout, login screen, permission-based route guard | Done 2026-11-28 |
