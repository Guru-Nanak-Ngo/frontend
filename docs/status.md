# Project Status (Front End)

**As of:** 2026-11-29 · **Checked against:** backend `79390ae`, mobile `e7cd85e` (`feat/auth` `b2a7fa1`), voice-agent `053df15`

A one-page summary for the team. Details live in [features.md](features.md) (screens), [api-contract.md](api-contract.md) (endpoints), [team-requests.md](team-requests.md) (what we need from others) and [deployment.md](deployment.md).

---

## 1. What's built

| Area | Screens | Who sees it (default roles) |
| --- | --- | --- |
| Landing and sign-in | Role picker with side panel and heartbeat animation, sign-in, home tiles | Everyone |
| My account | Change password, sign out everywhere | All staff |
| **Pass cards** | **Scan card** button on every screen, scan dialog with identity confirmation, link card, replace card, collect-the-card prompt after discharge | Scan: receptionist, nurse, doctor, lab, pharmacy, admins. Link: receptionist, nurse. Replace: receptionist, admins |
| **Triage and vital signs** | Triage queue, vital signs with NEWS2 score, nurse confirms the priority | Nurse (vitals), doctors and admins view |
| **Laboratory** | Lab worklist (STAT first), card check before collecting, specimen QR labels, results forms from the catalogue with flags and critical alerts, cancel with reason; **Lab** section on the patient record with **Order lab tests** | Lab technician; nurses and doctors view; doctors order |
| **Pass-card inventory and printing** | Generate QR cards in batches, register RFID cards, inventory with counts and history, print A4 card sheets, stickers or thermal labels (QR drawn offline). **Link card** right after registration and after check-in, and **Open visit and link card** for walk-ins | Create and print: receptionist, admins. View: nurse too |
| **Registration** | Today's provisional patients, duplicate check with scores and staff-confirmed merge, SHA verification by OTP, manual KYC | Receptionist, nurse, admins (merge: receptionist, admins) |
| Reception board | **Online bookings inbox** (approve, decline with reason, register new patients), day board per doctor (now serving, queue), one-click approve, check in, start, complete | All staff with appointments |
| **Public booking site** | Patients book without an account (`/book`): clinic, any or chosen doctor, time, details, confirm, reference. **Manage my booking** (`/my-booking`): look up, cancel, reschedule. M-Pesa payment with countdown and retry when fees are on | Patients (no sign-in) |
| **Doctor queue and consultation** | Own queue by priority with lab-results and critical markers; consultation with consent, typed notes, AI draft review (red flags, missing information), diagnoses, sign; order lab tests; prescribe from the catalogue or the notes | Doctors (admins and nurses view) |
| **Pharmacy** | Queue with amount due and blocks; counter with card check, dispensing plan (quantities, substitutes, not given), charge, payment, dispense, labels; catalogue and stock (restock, adjust, ledger, reorder list) | Pharmacist (catalogue: admins view) |
| **Bills and payments** | Visit bills, M-Pesa with live status, cash, waiver with reason, printable receipt slip; appointment fees on the appointment page | Receptionist, accountant, pharmacist, admins |
| **Checkout and admission** | Checkout by card scan (blockers, warnings, take payment, collect the card) or by visit search; admit or open an emergency visit with ward and bed, then link a card | Checkout: receptionist, nurse, admins. Admit: front office, nurse |
| **Clinic setup** | Departments, doctors, weekly hours, leave and extra clinics, hospital closures, appointment prices | Admins (doctors: their own hours) |
| Appointments | Booking with slot picker ("any doctor" or a chosen doctor), appointment page with timeline, reschedule, decline, cancel, no-show | Booking: receptionist, doctor, admins |
| Patients | Register list and search, new patient, record page (banner, masked ID, insurance cover, card, history), edit, archive | View: most staff. Archive: admins |
| Staff accounts | List, create, edit, roles, suspend, delete | Admins |
| Roles and permissions | Role list, permission matrix, role editor | Admins |
| **Settings** | Tabs per group (hospital, appointments, registration, triage, visits, laboratory, AI notes, billing, M-Pesa), forms drawn from the backend, masked secrets, M-Pesa test and rotate, Claude and Azure Speech connection tests with a privacy warning, **AI phone booking agent token** (generate, rotate, revoke; shown once) | **Super admin, hospital admin** |
| Audit log | Filters, change details, links to records | Admins |

Shared pieces: `PatientBanner`, `StatusBadge`, `ProgressStepper`, `QrScanInput`, `SlotPicker`, the reason-required confirm panels, and English and Kiswahili for all our own text.

Quality: **389 tests**, type-check and lint pass. The production build makes no outside calls. The camera QR library (`qr-scanner`) and the QR drawing library (`qrcode`) are bundled.

## 2. Production

| | |
| --- | --- |
| Front end | `https://nanak-web.techlup.co.ke`, served by `server.mjs`, which forwards `/api` (no CORS needed) |
| API | `https://nanak-api.techlup.co.ke/api/v1`. Sign-in works through the front end (checked 2026-11-29) |
| Deployed build | **Older than `main`.** Redeploy `main` to get Settings (including the phone agent token), nurse triage, pass-card printing, cards at registration and the lab |

Redeploy: push `main` the way you deployed before (for example `git push dokku main`). Keep `VITE_API_BASE_URL` **unset**. See [deployment.md](deployment.md).

> ⚠️ Demo logins (password `password`) work on the production API (**B16**). Don't enter real patient data until the backend turns demo data off.

## 3. Not built yet (and why)

| Area | Status |
| --- | --- |
| Imaging, theatre, ward rounds | No backend APIs yet |
| Live audio recording on the web | The mobile Take Notes app records; the web consultation types notes and reviews the draft |
| DHA records, diagnosis and medicine pickers | No backend APIs yet |
| Card "expired" state, live card events, identity-confirmation log | Proposed to the backend (**B19**) |

## 4. Waiting on other teams (most important first)

1. **B16:** turn off demo logins and demo data on public servers before real data. *Urgent.*
2. **B19:** pass cards that expire at discharge and are never reused, plus an identity-confirmation log.
3. **B15:** allergies and the name alert on the patient, so `PatientBanner` can show them.
4. **B6:** the `supervisor` role (the landing page already offers it).
5. **B14 / Q18 / Q19:** full-name patient search, and search terms kept out of URLs.
6. **B17:** a pointer to the existing record in the register 409.
7. **B18:** the demo patient still has an Indian phone number.
8. **T1 / Q13:** sign-off on call audio and transcripts going to ElevenLabs and Gemini. The voice-agent's new live console (`54c3cf5`) also shows patient speech, so keep it off, or restrict access, on shared servers (V4).
9. **T3 / T4:** brand approval and a Kiswahili review.
10. **B20 / Q23:** lab verification and release, a results inbox and critical-result notification.
11. **B21 / Q22:** APIs for the rest of the agreed patient flow (fees by SHA, call next, ward, theatre, imaging). Pharmacy, bills, release and admissions are now live and built.
12. **T6 / Q21:** the mobile app is becoming a receptionist front-desk app (`feat/auth`). Agree its scope next to web reception.
13. **B23 / B24:** the visit ID on consultations and doctor-queue entries, and an audit record of the counter identity check.

## 5. Decisions made

| Date | Decision |
| --- | --- |
| 2026-11-28 | Ten roles (backend keys plus `supervisor`). The UI checks permissions, never role names |
| 2026-11-29 | Work directly on `main`, no feature branches; docs updated with every change |
| 2026-11-29 | Production front end runs `server.mjs` (same-origin `/api` proxy) instead of `npx serve` |
| 2026-11-29 | **Merge rule (CLAUDE.md rule 3):** flag duplicates; merge only a provisional record into an existing one, **after staff confirm**. Never automatic |
| 2026-11-29 | Pass cards built on the backend's `/tags` API now; card expiry proposed to the backend (B19). `qr-scanner` approved as a dependency |
| 2026-11-29 | Cards are created and printed in the app (`qrcode` approved, default layout A4 2 × 5 credit-card sheets) and linked at check-in or for walk-ins |
| 2026-11-29 | Patient flow brief received and checked against the backend. Until the team decides Q22: its role names map onto the backend keys, and rule 3 (staff-confirmed provisional merge) stays. Lab built on the backend's own order states until B20 |
