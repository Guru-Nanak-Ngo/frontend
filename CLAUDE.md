# CLAUDE.md: Hospital System Front End

## Project
Front end for a hospital management system built for the Claude Impact Lab: Health (Nairobi) with Guru Nanak Ramgarhia Sikh Hospital. Backend is built by teammates. We build the UI against agreed API contracts. The backend team owns all data, including mock and fictional seed data. The front end does not create mock data.

Headline problem: **Right patient, right record** (same-name patients, one summary each). Read `docs/` before changing behaviour.

## Non-negotiable rules
1. **Fictional data only.** Never put real patient data in code, fixtures, screenshots, logs or commits.
2. **Staff decide, not the tool.** Anything automated (duplicate matches, drafted notes, cover suggestions) is a proposal. The UI needs an explicit staff confirmation and records who confirmed.
3. **Flag; merge only when staff confirm.** Possible duplicates are flagged with their match score and reasons. Never auto-merge. The only merge allowed is a **staff-confirmed** merge of a **provisional** record (created by a booking) into the patient's existing record, after an explicit confirm step. The backend audits it and archives the duplicate. (Decided 2026-11-29; see `docs/features.md` → Registration.)
4. **Closed network.** No CDN links, external fonts or runtime calls to outside services. Bundle all assets. Outside lookups (for example SHA) go through our backend and are optional: the UI keeps working without them.
5. **QR codes hold an opaque ID only.** Never name, ID number or health data.
6. **No patient data in URLs, localStorage, console logs or error messages.** Hiding a button is not security: handle 403 responses gracefully.
7. **No secrets in the repo.** Use `.env.example` with placeholders.

## Roles (these ten; keys match the backend `config/rbac.php`)
`super_admin`, `hospital_admin`, `supervisor`, `receptionist`, `nurse`, `doctor`, `lab_technician`, `pharmacist`, `accountant`, `patient`.

Full table, permissions and the backend proposal: `docs/roles.md`.

- Build the UI from the `permissions` array returned by `/auth/me`, not from role names. A user can hold several roles (for example `nurse` + `supervisor`).
- `receptionist` is the front office. `hospital_admin` is the admin; `super_admin` is IT/system owner.
- Doctors see vitals and notes only for visits assigned to them (or covered by them). Covering is a scope, not a role. Handle the access-denied state.
- `lab_technician` also covers imaging. `supervisor` covers theatre scheduling, inventory and shift cover. `pharmacist` covers pharmacy stock. `accountant` covers billing and fee clearance.
- `patient` is self-service on mobile and the voice agent only. It never logs in to this web app.

## Domain reference
- Visit status: `booked`, `registered`, `fee_cleared`, `triage_done`, `queued`, `called`, `with_doctor`, `orders_pending`, `results_ready`, `prescribed`, `dispensed`, `cleared`, `closed`. Branch: `admitted`, `theatre`, `post_op`, `discharged`.
- Lab steps: `ordered`, `payment_cleared`, `sample_collected`, `received`, `in_analysis`, `result_entered`, `verified`, `released` (plus `rejected`).
- Theatre steps: `requested`, `pre_op_assessment`, `consent_signed`, `scheduled`, `in_pre_op`, `in_theatre`, `surgery_in_progress`, `surgery_complete`, `recovery`, `handed_to_ward`.
- Identifiers: permanent patient number (`PT-000123`) and per-visit queue token (`C-014`).
- Never hard-code transition rules. Use `allowed_actions` returned by the API.

## External records: SHA / DHA (backend-owned)
- The backend calls SHA/DHA and owns any mock or simulated data. The front end only calls our backend endpoints and never calls DHA directly. Do not create mock DHA data or fixtures in this repo.
- **Registration:** add a **SHA lookup** button. It sends the entered ID type and number to the backend endpoint in `docs/api-contract.md` and handles these states: idle, loading, found, not found, ineligible, unavailable.
- Prefill only the fields the backend returns, and only after the lookup. Show a source badge on each prefilled field, keep it editable, never overwrite staff-typed values without confirmation, and have staff confirm before saving.
- Show the possible matches the backend returns (registration search, or "this ID already belongs to…"). Merge only as rule 3 allows.
- A failed or slow lookup never blocks registration. Allow manual entry and mark the record "unverified".
- **Diagnoses and prescriptions:** searchable pickers that call the backend terminology endpoints. Store the code with the entry.
- **Prior records:** a separate read-only "DHA records" panel on the patient summary, labelled with source and date. Never merged into the local record automatically. Importing an item is a deliberate, audited staff action.
- Do not invent fields. If an endpoint or field is missing, add it to the contract as a proposal and ask the backend owner.

## Stack and structure
Vue 3 + TypeScript + Vite + Pinia + Vue Router. Component library: whatever the team agreed (check `package.json`).

```
src/
  api/          typed API client
  components/   shared: PatientBanner, StatusBadge, ProgressStepper, QrScanInput
  features/     one folder per module (front-office, doctor, nurse, lab, pharmacy, ...)
  stores/       Pinia stores
  i18n/         en.json, sw.json (all UI text goes here)
```

## UI conventions
- Every clinical screen shows `PatientBanner` (name, age, sex, patient number, token, allergies, name alert).
- Use the shared status enums, `StatusBadge` and `ProgressStepper`. Do not invent new status strings.
- Possible-duplicate and name-alert states must be visible at a glance (banner, ward list rows).
- All text through i18n (English and Kiswahili). No hard-coded strings.
- Forms: validate, autosave clinical drafts, warn on unsaved changes, disable submit while saving.
- Front office and pharmacy screens are keyboard-first. Nurse and waiting-room screens use large touch targets.
- Accessibility: labels on inputs, visible focus, sufficient contrast.
- Brand colours and logo live in one design-tokens file. Placeholders until the team confirms them.

## How to work in this repo
- Check `docs/api-contract.md` before calling an endpoint. **Do not invent API fields.** If something is missing, add it to the contract as a proposal and ask the backend owner.
- Keep changes small: one feature or fix per task. Ask before adding a dependency.
- Run lint, type-check and tests before saying a task is done. Add tests for matching and alert logic.
- Use conventional commits (`feat:`, `fix:`, `docs:`, `chore:`). Branch names: `feature/<area>-<short-name>`.
- Update docs when behaviour changes. Do not leave TODOs without an owner.
- If a requirement is unclear, ask or list assumptions in the PR description. Do not guess on clinical or privacy behaviour.

## Definition of done
- Works against the backend on the closed network, with no internet.
- Handles loading, empty, error and access-denied states.
- English and Kiswahili strings present.
- No real data, secrets or console noise.
- Lint, types and tests pass. Docs updated.
