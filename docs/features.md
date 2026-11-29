# Built Features

What each screen does, who can open it, and which endpoints it calls. Update this file in the same PR that changes a screen.

## Branding

- Logo, emblem and favicon come from the hospital's public website (gurunanakhospital.co.ke), fetched 2026-11-28 and **bundled** in `src/assets/brand/` and `public/favicon.png`. Nothing loads from the internet at runtime.
- Colours live only in `src/styles/tokens.css`: logo royal blue `#0528e3`, website theme blue `#0621b4`, logo light blue `#1f66fb`, logo yellow `#facf07`. Yellow is never used for text on white; it's paired with dark blue text. Text and background pairs meet 4.5:1 contrast.
- `components/BrandLogo.vue` renders the full logo (`full`), the white-text logo for blue backgrounds (`light`) or the round emblem (`emblem`).
- Pending the team's final confirmation of brand use (CLAUDE.md: placeholders until confirmed).

### Layout and responsiveness

- Shared UI primitives live in `src/styles/base.css` (cards, forms, tables, filters, message blocks, definition lists) and are driven by `src/styles/tokens.css`. No dependency, font or asset is fetched at runtime.
- The header stays at the top while scrolling. Below 56rem its menu scrolls horizontally instead of wrapping into a tall stack; the user's name hides below 40rem while the avatar and role remain.
- Breakpoints: 56rem (landing panel stacks, header menu scrolls), 48rem (sign-in panel becomes one column), 40rem (tighter padding, definition lists stack, table cells compact). Grids use `auto-fill`/`minmax(min(100%, …))` so tiles collapse to one column on phones.
- Wide tables scroll inside `.table-wrap`; the page itself does not scroll sideways. Checked at 1440px, 1024px and 390px: no horizontal page overflow on the landing or sign-in screens.
- Entrance and hover motion is subtle and stops under `prefers-reduced-motion`. Focus rings and touch target sizes are unchanged.

## Landing page (`src/features/welcome/`)

| Route | Who | Endpoints |
| --- | --- | --- |
| `/welcome` | Anyone signed out (signed-in users go to home) | none |

- **Side panel** (left; on top on small screens): the white-text hospital logo, a one-line description of the system, three design principles (right patient right record, role-based screens with audit, English and Kiswahili), and a heartbeat line with a pulse sweeping across it (`components/PulseLine.vue`, inline SVG and CSS, no assets). The pulse is hidden from screen readers and stops for users who prefer reduced motion. On small screens the panel shrinks to logo, title, lead and pulse so the role tiles stay in view.
- Shows the nine staff roles from [roles.md](roles.md), grouped into clinical care, front office and finance, and management. Each tile links to `/login?role=<key>`. `patient` is never offered; patients are pointed to the mobile app.
- **The chosen role is a label only.** It shows on sign-in ("Signing in as Nurse") and personalises the greeting. It is kept in memory, never stored and never sent to the server. Access always comes from the account's real roles and permissions. If the account doesn't hold the chosen role, home shows a warning listing the roles it does hold.
- Only known staff role keys are accepted from `?role=`. Anything else is ignored.
- Opening `/` while signed out lands here. Deep links still go straight to sign-in and come back afterwards. Sign out returns here.

## Home (`src/features/home/HomeView.vue`)

- Greeting, the role you're working as, and tiles for every screen your permissions allow (`src/app/navigation.ts`, shared with the header menu).
- Roles whose clinical screens don't exist yet see only "My account", plus a note that their screens are coming.

## Sign in and session

| Route | Who | Endpoints |
| --- | --- | --- |
| `/login` | Anyone | `POST /auth/login` |
| every screen | Signed-in staff | `GET /auth/me` on page load, `POST /auth/logout` on sign out |

- The token is kept in memory and `sessionStorage`. It survives a reload and ends when the tab closes. It is never stored in `localStorage`.
- On `401` (expired, revoked or suspended), the session is cleared and the user goes back to sign in.
- Accounts whose only roles are `patient` or `voice_agent` get the access-denied screen.
- Each route declares the permission it needs (`meta.permission` in `src/router/index.ts`). Without it, the user sees `/access-denied`. The server still enforces every permission.

## My account (`src/features/account/`)

| Route | Who | Endpoints |
| --- | --- | --- |
| `/account` | Every signed-in staff member (header link "My account") | `POST /auth/change-password`, `POST /auth/logout-all` |

- Shows your own profile (read-only). Changes to name, email or roles go through an administrator.
- **Change password:** checks before sending (8+ characters, letters and numbers, different from the current one, confirmation matches). Production is stricter, and the server's message appears next to the field. You stay signed in here, and every other device is signed out. The password fields are cleared after every attempt.
- **Sign out everywhere:** needs a confirm step. It signs out every device, including this one, then goes to sign in. If the call fails, you stay signed in and see the error, so you never believe other devices are signed out when they aren't.

## Triage and vital signs (`src/features/triage/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/triage` | `triage.view` (nurse, doctor, receptionist, admins) | `GET /triage/queue?department=` |
| `/triage/:visitId` | `visits.view`. Recording needs `vitals.record` (from the visit's `allowed_actions`); confirming the priority needs `triage.perform` (nurse) | `GET /visits/{id}`, `GET/POST /visits/{id}/vitals`, `POST /visits/{id}/triage` |

- **Queue (nurse station):** checked-in patients waiting for triage, longest wait first, with minutes waiting, arrival time, doctor or department, chief complaint, and the score and suggestion once vitals are in. Large touch targets, a department filter, refresh every minute. **Scan card** opens the shared scan dialog. After the identity check, it offers **Triage** for that visit.
- **Record vital signs:** the score-relevant (NEWS2) measurements first: respiratory rate, SpO₂ (plus supplemental oxygen), temperature, blood pressure, pulse, consciousness (ACVPU). Then optional weight, height, pain, glucose and MUAC, plus chief complaint and notes. **Client checks mirror the backend's plausible ranges**, so typos like 394 °C are caught, as are a missing half of the blood pressure and diastolic not below systolic. Server 422s show next to the field. Readings are append-only.
- **Result:** NEWS2 score and level (adults; children show "no NEWS2, red flags only"), each flag marked **warning** or **critical** (backend text), and the **suggested** priority.
- **Set the priority:** large Emergency, Urgent and Standard choices, **preselected from the suggestion but always confirmed by the nurse** ("the score supports your judgement"). Choosing a different priority **requires a reason** (the backend enforces it too). Confirming puts the patient in the doctor's queue, then **Next patient**. Triage can be repeated if the patient deteriorates.
- **Readings table:** every reading for the visit (time, RR, SpO₂, temperature, BP, pulse, ACVPU, NEWS2, by).
- Appointments list `record_vitals` but have no visit ID, so the board and appointment page show **Triage**, which opens the patient's active visit (`composables/useOpenTriage.ts`). The appointment page explains that vital signs are needed before the doctor can start.
- Flag messages and enum labels from the backend are English (Q6). Our own labels and units are translated.

## Pass cards (scan, link, replace)

Pre-printed patient cards (QR, optionally RFID) identify the patient at every station from check-in to checkout. The backend owns card state. The front end only shows what it returns. Built on the backend's **patient tags** API (see [api-contract.md](api-contract.md) → Pass cards).

| Where | Who | Endpoints |
| --- | --- | --- |
| **Scan card** button in the header, the same dialog on every screen and station | `tags.scan` (receptionist, nurse, doctor, lab, pharmacy, admin) | `POST /tags/scan` `{ value, purpose }` |
| **Pass card** section on the patient record, and on the appointment page once checked in or in consultation | `visits.view` to see; `tags.assign` to link; **front office** (`tags.assign` + `tags.manage`) to replace | `GET /patients/{id}/visits`, `POST /tags/pair`, `POST /tags/{id}/lost`, `POST /tags/{id}/retire` |

- **`QrScanInput`:**
  - **USB or keyboard-wedge scanners** type the code and press Enter;
  - **manual entry** of the printed card number (Enter or **Look up**);
  - **camera** via `qr-scanner`, bundled and loaded only when the camera is opened, so it works offline.

  It emits one value per scan and ignores repeats within 1.5 s. Feedback (reading, read, invalid, no camera, camera refused) is announced to screen readers. Everything works from the keyboard. Values are opaque: never parsed, logged or put in URLs (scans are POSTs).
- **`ScanResultDialog`** (with `CardStatusBadge` and `PatientBanner`). Any page can open it with `useScanDialog()`, and after the identity check it offers **Triage** when the visit allows recording vitals:
  - **active** (backend `assigned` with a patient): banner with the card, then **staff must confirm name and date of birth with the patient**. Links into the record and today's appointments appear only after **Yes, name and date of birth match**. **No, they don't match** blocks and sends the patient to front office.
  - **unassigned** (`available`): "Card not linked. Send the patient to front office." Nothing opens.
  - **void** (`lost` or `retired`): a blocking red state with the backend's reason. Nothing opens.
  - **expired:** a blocking red state, "Card expired, patient discharged <date>. Do not use." Ready for when the backend adds the state (B19). Nothing opens.
  - **not found** (404), **no permission** (403), **network:** a clear message. Nothing opens.
  - The scan `purpose` sent for the audit log follows the user's station (front office, triage, consultation, lab sample, medication, ward).
- **Link card:** scans the card first. Cards that are **active, expired or void are refused** before any pairing. An unassigned card is paired with the patient's **open visit**. There are clear messages if the patient already has a card (use Replace) or isn't checked in yet.
- **Replace card** (front office only): the reason (lost or damaged, plus text) is required. The order is safe: check the new card is unused → link it with `replace: true` → then void the old card (`/lost`, or `/retire` if damaged). A failure never leaves the patient without a working card.
- **Staff who can see but not replace a card** (for example doctors) see the current card only. They no longer also get the "no open visit" note (fixed 2026-11-29).
- **Discharge:** after a checkout in the last 24 hours, the patient record says "Visit closed … collect the card from the patient".

**Assumptions and limits (until backend B19):**
1. **Linking needs an open visit,** so it happens at check-in (the board offers it straight away) or, for walk-ins, with **Open visit and link card**. It doesn't happen at registration.
2. **Cards are reused by the backend:** checkout returns a card to `available`. So a discharged patient's card scans as "not linked", not "expired", and front office could pair it again. The non-reusable `expired` state is proposed (B19).
3. **No `CardExpired` push:** screens show the change on their next load. There's no live update.
4. **The identity confirmation is enforced in the UI but not logged separately.** The scan itself is audited (`viewed`, with `purpose`). A confirmation endpoint is proposed (B19).
5. **The QR value equals the printed card number** (`GNH-TAG-…`) in the backend today. The front end treats both as opaque. A separate opaque token is proposed (B19).
6. **Nurses can link cards** (the backend gives them `tags.assign`) but **can't replace** them; replacing needs `tags.manage`.

## Laboratory (`src/features/lab/`)

The doctor orders tests, the lab checks the patient's card, collects and labels samples and enters results, and the doctor sees the results (critical values in red). Built on the backend's lab API ([api-contract.md](api-contract.md) → Laboratory).

| Screen | Who | Endpoints |
| --- | --- | --- |
| **Lab worklist** `/lab`: open orders, STAT then urgent then routine, oldest first; filters (status, priority, date) and search (order number, specimen label, patient); critical and abnormal markers; refreshes every minute. **Scan patient**: card check and identity confirmation, then the patient's open orders (one order opens directly) | `lab_orders.view` (lab technician, nurse, doctor, admins). Scan: `lab_orders.collect` or `lab_orders.record_results` | `GET /lab-orders`, `POST /lab/scan` |
| **Lab order** `/lab/orders/:id`: priority and status, red **CRITICAL** banner naming the ordering doctor, `PatientBanner` with visit number, progress stepper, ordered by, clinical notes, collected by | `lab_orders.view` | `GET /lab-orders/{id}` |
| **Collect samples:** scan the card **on this order** (wrong patient, unlinked, lost, retired or unknown card = red STOP, nothing collected). On a match staff must still press **Yes, name and date of birth match**. Then choose samples and collect; the scan is sent again so the backend re-checks it | `collect` in `allowed_actions` | `POST /lab/scan` `{ value, lab_order_id }`, `POST /lab-orders/{id}/collect` `{ items?, scan_value }` |
| **Specimen labels:** one QR label per specimen (`LAB-000123-1 · FBC`), printed on the thermal-label layout of `QrLabelSheet`. Only the labels print | after collection | none (labels drawn locally) |
| **Results:** a form per test drawn from the catalogue (numbers with unit and reference range, choice lists, free text) and optional notes. Checks every field is filled and numbers are numbers (decimal comma accepted); the backend's 422 messages show per field. After saving: value, unit, range and flag per parameter; critical rows in red; a critical or abnormal save shows as an alert | `record_results` in `allowed_actions` | `GET /lab-tests`, `POST /lab-order-items/{id}/results` |
| **Cancel order:** reason required, confirm step; only before any result | `cancel` in `allowed_actions` | `POST /lab-orders/{id}/cancel` |
| **Patient record → Lab:** the patient's orders with results and flags, links to each order. **Order lab tests** (search the catalogue, tick tests, priority, clinical notes) on the patient's **open visit** | View `lab_orders.view`. Order `lab_orders.create` (doctors) + `visits.view` | `GET /patients/{id}/lab-orders`, `GET /patients/{id}/visits`, `POST /visits/{id}/lab-orders` |

**Statuses.** The screens show the backend's lab order states (ordered, sample collected, results in progress, results ready, or cancelled) as their own `labOrder` workflow in the shared `ProgressStepper` and `WorkflowStatusBadge`. The CLAUDE.md lab list (payment cleared, received, in analysis, verified, released, rejected) is **not** used yet: the backend has no such steps, and showing "verified" when nobody verified would mislead. Proposed to the backend as **B20**.

**Assumptions** (Q23):
1. **Results are visible to the doctor as soon as they're entered.** There's no verification or release step in the backend (B20).
2. **The card check is enforced before collecting samples,** whatever the `lab.require_wristband_scan_for_collection` setting says. **Entering results doesn't need a card scan,** because it happens at the bench, often after the patient has left. The specimen label ties the sample to the order.
3. **Specimen labels carry no patient name or date of birth**, only the specimen number and test code (CLAUDE.md rule 5). Many labs print the name and DOB in text on the tube; that needs a decision.
4. **No "my results" inbox for doctors yet.** Results show on the patient record and the worklist. A filter for the ordering doctor and a critical-result notification are proposed (B20).
5. **Imaging** has no backend API, so it isn't built.

**Checked live** (local backend `6f6e0e1`, 2026-11-29):
- As the lab technician:
  - scanning another patient's card on `LAB-000001` showed the backend's "WRONG PATIENT" stop;
  - the right card, once confirmed, collected 2 samples and printed 2 QR specimen labels;
  - a glucose of 1.9 mmol/L on `LAB-000006` showed "Critical low" and the red banner.
- As the doctor: the patient record listed the orders, and **Order lab tests** sent `LAB-000009`.

## Pass-card inventory and printing (`src/features/tags/`)

Front office creates blank cards, prints them, and links one to the patient's visit when they arrive. Menu **Pass cards** (`/admin/tags`).

| Screen | Who | Endpoints |
| --- | --- | --- |
| **Inventory** `/admin/tags`: counts per state (unused, in use, lost, retired) as filters, search by card number or chip, batch filter, **scan to find**, table with linked patient number and visit, pagination | `tags.view` (receptionist, nurse, admins) | `GET /tags?status&label&q&page&per_page` (`meta.counts`) |
| **Generate QR cards:** how many (1–200) and a batch name. Shows the range created, then **Print these cards** | `tags.manage` (receptionist, admins) | `POST /tags/batch` `{ count, label }` |
| **Register an RFID card:** tap the card on a USB reader (it types the chip number and Enter), or type it. A card number is assigned. Duplicate or bad chip numbers show the backend's 422 message | `tags.manage` | `POST /tags` `{ rfid_uid, label? }` |
| **Card page** `/admin/tags/:id`: state, QR content, chip, current patient and visit, and **who has used this card** (linked, released, by whom, why). Actions with a confirm step and an optional note: edit batch or chip, release from patient, mark lost, retire; **Print this card** | `tags.view`; edit and retire `tags.manage`; release and lost `tags.assign` | `GET /tags/{id}` (with `history`), `PATCH /tags/{id}`, `POST /tags/{id}/release\|lost\|retire` |
| **Print** `/admin/tags/print`: a batch (`?label=`, its unused cards) or the cards ticked in the inventory. Layout picker, card and page count, preview, **Print** (browser print dialog) | `tags.view` | `GET /tags?label&status=available&per_page=200` |

**Printing**
- QR codes are drawn in the browser by the bundled **`qrcode`** library (loaded only on the print page), so printing works offline. The QR holds **exactly the backend's `qr_payload`** (an opaque card code, CLAUDE.md rule 5). Labels show only the hospital name, logo and card number: **no patient data**.
- Layouts (`components/QrLabelSheet.vue`, reusable for lab specimen labels later):
  - **Pass cards** (default): A4, 2 × 5 credit-card size cards (85.6 × 54 mm), with cut lines. Print on card stock and cut, or on pre-perforated CR80 sheets;
  - **Sticker sheet:** A4, 3 × 8 labels (63.5 × 33.9 mm);
  - **Thermal label:** one 50 × 25 mm label per page, for a label printer.
- Print at **100% scale ("Actual size") with headers and footers off**. The app header and buttons are hidden when printing.
- The cards ticked in the inventory are passed to the print page in memory (Pinia), never in the URL.

**Attaching a card when the patient arrives or registers**
- **At registration:** after **Complete registration** (provisional patient) or **New patient**, front office (`tags.assign`) gets a **Give the patient a pass card** step before moving on. Scanning an unused card links it. With `visits.open` an outpatient visit is opened if the patient has none (`open_visit: true`), and a later appointment check-in **reuses that visit** (the backend keeps one active visit per patient). **Skip for now** goes on without a card. Staff without `tags.assign` go straight to the record or appointment, as before.
- **Reception board:** after **Check in**, a **Link card** dialog opens for that patient (staff with `tags.assign`). Scan or type the card; it is paired with the visit check-in just opened. **Skip for now** closes it; the card can be linked later from the patient record.
- **Walk-ins with no appointment** (or a skipped card): on the patient record, **Open visit and link card** (`tags.assign` + `visits.open`) opens an outpatient visit and links the card in one step (`POST /tags/pair` with `open_visit: true`).
- The checks from **Link card** above still apply: only an unused card can be linked.
- **Admission (inpatient):** the backend has no admission API yet (B21), so cards are linked at registration, arrival or check-in. An admitted patient keeps the card from their visit.

**Checked live** (local backend, as the receptionist, 2026-11-29): registered a new patient (`GNH-000205`) and linked card `GNH-TAG-000203` in the same flow (visit `V-000026` opened); generated 6 cards, printed them on one A4 page, decoded a printed QR with the camera library (`GNH-TAG-000201`, same as its caption), opened a walk-in visit with a card (Active, `V-000025`), marked a card lost and scanned it (lost, red alert). The check-in dialog is covered by tests only: the backend offers check-in only on the appointment's day and there were no slots left that night.

## Registration (`src/features/registration/`)

Patients booked online or in the app arrive with a **provisional** record. Reception registers them (KYC) before check-in; the backend blocks check-in until then.

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/registration` | `patients.register` | `GET /registration/queue?date=` |
| `/patients/:id/register` (optional `?appointment=<ULID>`) | `patients.register` (merge needs `patients.merge`) | `POST /registration/search`, `POST /registration/sha/consent`, `POST /registration/sha/verify`, `POST /patients/{id}/register`, `POST /patients/{id}/merge` |

- **Queue:** the day's appointments whose patient is still provisional (today in Nairobi by default), each with **Register**. Registering from here returns to that appointment, where **Check in** now appears.
- **Step 1, Existing records:** runs automatically with the provisional patient. Each match shows its **score (50–100)**, the backend's reasons ("Same identification number", "Similar name and same date of birth"…), DOB, phone and status. Scores of 80 or more are marked strong (red edge). **This is the same person: merge** opens a confirm step that explains what moves and what is archived. Only on **Yes, merge now** does it call merge (CLAUDE.md rule 3: staff-confirmed, provisional only, never automatic). Then it opens the existing record, or returns to the appointment. **None of these is the patient** continues. Search is a POST, so identifiers stay out of URLs.
- **Step 2, Verify with SHA:** ID type and number → **Send code via SHA** → the code goes to the member's SHA phone (shown masked) → **Verify code** → the SHA details (CR number, name, DOB, ID, county, membership) for the patient to confirm. The states cover CLAUDE.md's list:
  - **found:** verified;
  - **ineligible:** membership not active, warned but registration is allowed;
  - **not found:** `404`;
  - **unavailable:** `503` or no network;
  - **already on file:** "this ID already belongs to GNH-…", which offers merge.

  Not found and unavailable lead straight to **Register manually**, so SHA problems never block registration.
- **Step 3, Complete registration:**
  - **With SHA:** identity comes from SHA as received. The backend ignores form values for these fields, so they're shown read-only with a **From SHA** badge. If they're wrong, **Details are wrong: register manually** switches to the manual form (Q20). Staff add next of kin (required), phone and optional details.
  - **Manual:** a KYC form prefilled from the provisional record, marked **Not verified with SHA**. Name, sex, DOB, county, phone and next of kin are required. An ID document is required from age 18 (backend `adult_age`).
- If registering fails because another record already has this ID (409), the page goes back to step 1 and searches by that ID, so staff can merge.
- The patient record shows the registration status badge, **Complete registration** for provisional patients, the ID document (masked until Show) and **insurance cover** (SHA member number, scheme, status).
- The reception board and appointment page show **Register patient** whenever `allowed_actions` contains `register`. Check-in only appears once the patient is registered.
- SHA test IDs (backend mock, `docs/sha-mock.md`): ending in `0` = not on SHA; `00000000` = SHA down; ending in `9` = inactive cover; anything else = active. OTP `123456`.

## Reception board (`src/features/reception/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/reception` | `appointments.view` | `GET /appointments/board?date=&department=`, `GET /appointments?status=pending\|approved&from=today&per_page=100` (online bookings), `GET /departments?active_only=1` (filter, `departments.view`), `POST /appointments/{id}/{action}` |

- **Online bookings inbox** (top of the page, with a count): every booking request still **waiting for approval**, from any day onwards (website, patient app or AI phone agent), with patient, reference, time, clinic, doctor or "any doctor", visit type and the patient's reason. **Approve** in one click, **Decline** with a reason the patient sees, **Register patient** for a new (provisional) patient, or open it. Below: **approved** self-service bookings whose patient is **still provisional**, so reception registers them before the visit. Refreshes every minute; an approve or decline reloads the board.
- If online bookings are confirmed straight away (Settings → Appointments, approval for online bookings off), they skip "waiting for approval" and appear only in the "still to register" list.
- One day's clinic board, defaulting to **today in Nairobi time**, with a date picker, "Back to today", and a department filter. All times show in Nairobi time (`formatTime`, `hospitalToday`), whatever the PC's own time zone.
- **Totals strip:** counts per status (awaiting payment, awaiting approval, confirmed, checked in, in consultation, completed, did not attend, cancelled).
- **One column per doctor:** **Now serving** (queue number and patient), **Waiting** (checked-in patients in queue-number order), then that doctor's appointments by time, with status badges.
- **Buttons come only from each appointment's `allowed_actions`.** One-click steps run on the board: approve, check in, start, complete. After a step the board reloads and shows e.g. "Checked in: … Queue number 3". Steps that need a reason (decline, cancel) or a decision (no-show) go through **More actions** to the appointment page.
- Refreshes every minute while the tab is visible, and straight away when you come back to the tab.

## Booking (`src/features/appointments/BookAppointmentView.vue`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/appointments/new` (optional `?patient=<ULID>`) | `appointments.create` | `GET /patients` (search), `GET /patients/{id}`, `GET /departments`, `GET /practitioners?department=`, `GET /availability`, `POST /appointments` |

- Reached from **New appointment** on the reception board, or **Book appointment** on a patient record (which preselects the patient by opaque ID).
- **1. Patient:** search (same rules as the register) and pick a result showing name, GNH number, DOB and phone, so staff can confirm. The patient must already be registered (search first, right patient, right record). There's a link to register if not found.
- **2. Department, doctor and time:** **Any doctor** sends `department` and the backend assigns the least-busy free doctor. A chosen doctor sends `practitioner`. Slots come from `SlotPicker`.
- **3. Details:** visit type (new, follow-up, review), walk-in, reason (shown to the patient), internal staff notes.
- A summary line confirms who, when and which doctor before booking. If the slot was taken meanwhile (409), the slots reload and staff are asked to choose another. Unsaved-changes warning.

## Public booking site (`src/features/public-booking/`)

Patients book without an account. These pages use their own **patient shell** (logo, Book / Manage links, language switch, hospital phone, email and address from `booking-config`, and an emergency notice), never the staff header.

| Route | Sign-in | Endpoints |
| --- | --- | --- |
| `/book` | none | `GET /public/booking-config`, `/public/departments`, `/public/departments/{slug}/practitioners`, `/public/availability`, `/public/fees/quote`, `POST /public/appointments` |
| `/my-booking` | none | `POST /public/appointments/lookup`, then 🔑 `GET /public/appointments/{reference}`, `POST …/cancel`, `…/reschedule`, `…/pay`, `GET …/payment-status` |

- **Closed:** if `booking.enabled` is false (or any call returns 503) the page says online booking is unavailable and shows the hospital phone. No clinics returns its own message.
- **Wizard:** 1. clinic, doctor (**Any available doctor** by default, which leaves `practitioner` out) and visit type; 2. time with `SlotPicker` on public availability, plus the fee from the quote when fees are on; 3. patient details (first and last name, other names, sex, date of birth, Kenyan mobile, email, reason, consent) with a hidden honeypot; 4. review. Each step validates before moving on. Unsaved-changes warning.
- **Errors:** 409 (slot taken, or the patient already has an appointment then) returns to the time step and reloads slots. 422 field errors are shown on the fields; rule refusals (e.g. 3 upcoming bookings) are shown as the server words them. 429 has its own message.
- **Confirmation:** the reference in large type with "write it down", the status message for patients (table in `public-booking.md`), and links to manage or book again.
- **Manage my booking:** lookup by reference + phone, with one message for a wrong reference or phone. Then the booking, **Cancel** (confirm, optional reason) and **Change date or time** (same clinic) only when `can_cancel` / `can_reschedule`, plus Refresh. Cutoff and reschedule-limit refusals show the server's message. A 401 (token expired after 30 minutes) clears the session and asks the patient to look up again.
- **M-Pesa:** for `pending_payment`, a panel shows the amount, a countdown to `payment_due_at`, and polls `payment-status` every 4 s until paid (receipt shown), failed (message and **Try again**, optionally from another number) or expired (**Book again**). Polling stops when the page closes.
- **Privacy:** no reference, phone or token in page URLs; the booking and token live in memory only (a reload means looking up again); the lookup phone is cleared after use. The reference does appear in the backend's API paths (B22).
- The landing page links patients here.

## Appointment (`src/features/appointments/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/appointments/:id` | `appointments.view` | `GET /appointments/{id}`, `POST /appointments/{id}/{approve\|reject\|cancel\|check-in\|start\|complete\|no-show}` |

- `PatientBanner` (with the queue number as the token once checked in), booking details (department, doctor, visit type, channel, reason, internal staff notes), patient phone with a link to the record, fee and payment status, and the **timeline** (each event, status change, who did it, and the reason).
- Actions are exactly the supported part of `allowed_actions`: approve, check in, start, complete, **reschedule**, no-show, decline, cancel. Each needs a confirm step. **Decline and cancel need a reason** (the backend requires it, and the patient is told). Approve, complete and no-show take an optional note.
- **Reschedule:** the same `SlotPicker`, defaulting to the current doctor. Staff can pick another doctor in the same department, and the doctor is only sent if changed. Optional reason. A 409 "slot taken" reloads the slots.
- **Not on this screen yet:** payments (`collect_payment`, `waive_fee`). When the API allows them, a hint says so. They are never faked.
- Appointment statuses, actions, events, channels and payment states are translated (en/sw). Anything new from the backend falls back to the backend's own label.

## Patients (`src/features/patients/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/patients` | `patients.view` | `GET /patients` (`q`, `gender`, `source`, `sort`, `direction`, `page`) |
| `/patients/new` | `patients.create` | `POST /patients` |
| `/patients/:id` | `patients.view` | `GET /patients/{id}`, `DELETE /patients/{id}` (archive, `patients.delete`) |
| `/patients/:id/edit` | `patients.update` | `GET /patients/{id}`, `PATCH /patients/{id}` (changed fields only) |

- **Register list:** search is focused on load (keyboard-first). It's debounced and matches first or last name, phone in any format, GNH number or national ID. The hint tells staff to search one name at a time, because the backend can't match a full name yet (Q18). Search terms stay in page state and never appear in this app's URLs. The API itself takes them in its query string (Q19). The empty result offers "Register patient".
- **Register / edit form:** identity, contact, next of kin and source sections (`staff` or `walk_in`). Client checks mirror the backend: required names and phone, **Kenyan mobile** phones (`src/domain/phone.ts`, the same rule as the backend), date of birth not in the future, and lengths. Phones are sent normalised (`2547…`). A missing date of birth shows a warning, because the backend skips its duplicate check without one. Edit sends only changed fields. Unsaved-changes warning, and submit disabled while saving.
- **Duplicates (flag, never merge):** when the backend refuses an exact duplicate (409), the form shows "This patient may already be registered", the existing GNH number and **Open existing record**. Nothing is merged or overwritten. Same-name patients with different details aren't flagged yet; that needs the backend (Q17, B2).
- **Record page:** `PatientBanner` (name, sex, age, date of birth, GNH number) and contact, identity, next of kin and record details. The **national ID is masked** (`•••••678`) until staff press Show. "History of this record" opens the audit log filtered to the patient (`audit_logs.view`). **Archive** needs `patients.delete` and a confirm step.
- `components/PatientBanner.vue`: the identity strip for clinical screens. It has an optional `token` (visit or queue). **Allergies and the name alert aren't shown, because the backend doesn't provide them yet (B15).** They will be added when it does, never made up.
- The audit log now labels all backend record types (patient, appointment, payment, visit, patient tag…) and links patient entries to the record.

## Staff accounts (`src/features/admin-users/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/admin/users` | `users.view` | `GET /users` (search, role, status, sort, page). Also `GET /roles` for the role filter, if the user has `roles.view` |
| `/admin/users/new` | `users.create` | `GET /roles`, `POST /users` |
| `/admin/users/:id` | `users.view` | `GET /users/{id}`, plus the actions below |
| `/admin/users/:id/edit` | `users.update` | `GET /users/{id}`, `PATCH /users/{id}` (changed fields only) |

Actions on the account screen. Each one is shown only when the user has the permission, and each needs an explicit confirm:

| Action | Permission | Endpoint | Notes |
| --- | --- | --- | --- |
| Change roles | `users.assign_roles` + `roles.view` | `PUT /users/{id}/roles` | `super_admin` is offered only to super admins |
| Suspend / reactivate | `users.suspend` | `PATCH /users/{id}/status` | Optional reason, saved in the audit log. Suspending signs the user out everywhere |
| Delete | `users.delete` | `DELETE /users/{id}` | Soft delete: the record stays for the audit trail |

Rules (in `userRules.ts`, with unit tests):
- Your own account: no role, status or delete actions. The screen explains why.
- A `super_admin` account can only be changed by a super admin.
- Edit sends only the changed fields. A blank password keeps the current one. A new password signs the user out on all devices.
- Validation errors from the server (`422`) appear next to the right field. Server messages are English only for now (Q6).
- The form warns before you leave with unsaved changes. Submit is disabled while saving.
- Search and filters stay in page state, not in the URL.

## Roles and permissions (`src/features/admin-roles/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/admin/roles` | `roles.view` | `GET /roles`, `GET /roles/matrix` |
| `/admin/roles/:name` | `roles.view` (editing needs `roles.update`) | `GET /roles/{name}`, `GET /roles/matrix`, `PUT /roles/{name}/permissions` |

- The overview lists every role (users, permission count, system or custom) and a full role × permission table.
- The editor groups permissions by module. Saving takes two steps: **Review changes** shows exactly what is added and removed and how many users are affected, then **Save permissions**.
- Rules (in `roleRules.ts`, mirroring the backend policy):
  - Only a super admin can edit the `super_admin` role.
  - You can't add a permission you don't hold yourself. Those checkboxes are disabled.
  - The backend refuses a save if the role keeps **any** permission you don't hold (Q14). The screen lists them, and you can remove them or ask a super admin.
- Editing a **system** role shows a warning: `rbac:sync` resets system roles on every backend release, so lasting changes belong in the backend's `config/rbac.php`.
- Permission names show as translated "Module: Action" labels. Unknown modules or actions fall back to the raw name.
- Warns before you leave with unsaved changes.

## Doctor queue and consultation (`src/features/doctor/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/doctor` | `consultations.view` (menu: `consultations.conduct`) | `GET /appointments/doctor-queue?date&mine=1`, `POST /appointments/{id}/start`, `GET /appointments/{id}/consultation` |
| `/consultations/:id` | `consultations.view` (actions only for the doctor running it) | `GET /consultations/{id}`, `POST …/consent\|transcript\|pause\|resume\|stop\|draft\|sign`, `PATCH …/notes`, `GET /patients/{id}/visits`, `POST /visits/{id}/lab-orders`, `POST/GET /visits/{id}/prescriptions`, `GET /consultations/{id}/prescription-draft`, `GET /drugs?q=` |

- **Queue:** the doctor's own list by default (any date). The patient in consultation comes first, then lab results ready, then emergency → urgent → standard. Each entry shows queue number, patient, chief complaint, triage priority, NEWS2, flags and a lab marker: results ready, **red CRITICAL**, partly ready, or at the lab. Checked-in patients waiting for the nurse are listed below. **Start consultation** / **Open consultation** come from `allowed_actions`. Refreshes every 30 s.
- **Consultation:** patient banner, triage and latest vitals. While live: confirm consent (with language), type observations, see the transcript (audio comes from the mobile Take Notes app), pause, resume, draft now, stop. While Claude drafts, the page polls every 3 s.
- **Review and sign:** every notes field is editable, with **diagnoses** (description, ICD-10, certainty) and **medications** rows. The AI draft is labelled, and its **red flags** and **missing information** are shown prominently and never sent back. Save, write a new draft (asks first if there are unsaved edits), and **Sign** (needs an assessment or a plan, asks to confirm, optionally completes the appointment). Signed notes are read-only, with who signed and when. Unsaved-changes warning.
- **Orders:** the patient's lab section (results and **Order lab tests**, linked to the consultation) and **Prescribe**: search the catalogue with stock shown, add a drug the hospital doesn't stock by name ("buy outside"), or **Use the consultation notes** to prefill. The backend works out quantities (needed for "when needed" or no duration). Server errors land on the drug row. The visit's prescriptions are listed with their status.
- The consultation has no visit ID in its response, so the active visit comes from `GET /patients/{id}/visits` (team request B23).

## Pharmacy (`src/features/pharmacy/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/pharmacy` | `prescriptions.view` (menu: `prescriptions.dispense`) | `GET /prescriptions?status&q`, `POST /tags/scan` |
| `/pharmacy/prescriptions/:id` | `prescriptions.view` | `GET /prescriptions/{id}`, `POST …/charge\|dispense\|cancel`, `GET /visits/{id}/bill`, bill payments |
| `/pharmacy/drugs` | `pharmacy.view` (edit: `pharmacy.create` / `pharmacy.update`) | `GET/POST /drugs`, `PATCH /drugs/{code}`, `POST /drugs/{code}/stock`, `GET /drugs/{code}/movements` |

- **Queue:** open prescriptions, oldest first (or any status), search by patient or RX number, the amount due and `dispense_blocked_reason`. **Scan a card** finds the patient's prescriptions (opens straight away when there is one). Refreshes every 20 s.
- **Counter:** 1. confirm the patient: scan the card (a card of another patient, or a lost, retired or unknown card, stops; a match still needs name and date of birth confirmed) or, without a card, confirm name and DOB by asking. Charge and dispense stay disabled until then. 2. The dispensing plan: change the quantity, substitute a catalogue drug, or 0 to not give an item, with a note for every change; only changed items are sent, and after a charge the plan is locked. 3. With pharmacy billing on: **Charge to the bill**, then the bill panel to take M-Pesa, cash or a waiver. 4. **Dispense**. 5. **Print labels** for what was given (drug, dose, frequency, instructions, patient, RX). A doctor can cancel with a reason.
- **Catalogue and stock:** search, low-stock reorder list, inactive drugs; price per unit and stock (red out of stock, amber at or below the reorder level). Add (code in capitals, opening stock) and edit. Per drug: restock, return or adjustment (adjustments need a note; only they can remove stock) and the stock ledger.

## Bills and payments (`src/features/billing/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/billing` | `billing.view` | `GET /bills?status&q` |
| `/billing/:id` | `billing.view` (collect: `payments.collect`; waive: `payments.waive`) | `GET /bills/{id}`, `POST /bills/{id}/payments/mpesa\|cash\|waive` |
| Appointment page → Fee | `payments.collect` / `payments.waive` (from `allowed_actions`) | `POST /appointments/{id}/payments/mpesa\|cash\|waive`, `GET /appointments/{id}` |

- **Bill panel** (also used at the pharmacy counter and at checkout): lines with category, totals, balance. **M-Pesa** (number prefilled from the patient, editable) sends a prompt for the whole balance and polls every 4 s until the bill is settled; **cash** takes an optional receipt number; **waive** needs a reason. A 409 says another prompt is still open. Payments are listed with their status and M-Pesa receipt.
- **Receipt slip:** hospital, bill, patient and visit numbers, lines, totals and successful payments (M-Pesa receipt or reference). It says "Statement" while a balance remains. Printing shows only the slip. No clinical details on it.
- **Appointment fee:** on the appointment page, M-Pesa (polls the appointment until paid), cash, or waiver with a reason, plus the fee's payment history. Check-in needs the fee paid or waived.

## Checkout (`src/features/checkout/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/checkout` | `visits.checkout` (and `tags.scan`) | `POST /visits/checkout/scan`, `GET /visits?status=active&q=`, `POST /visits/{id}/checkout`, `GET /visits/{id}/bill`, bill payments |

- Scan the card to preview: red **blockers** (an unpaid bill, with **Take payment** opening the bill panel; the preview runs again once paid) and amber **warnings** (prescription not collected, lab still running, consultation not completed).
- Staff confirm name and date of birth, then **Check out** with an optional reason. If something changed since the preview, the live state is shown instead.
- Afterwards: **"Collect card … and return it to the card box"**. The backend has released the card.
- No card (lost, forgotten): search the active visit, confirm, check out by visit. An unpaid-bill refusal loads the bill so it can be paid there.

## Admission (`src/features/visits/AdmitPatientPanel.vue`)

- Patient record → **Admit or open an emergency visit** (`visits.open`): type (inpatient or emergency), department, doctor, ward and bed (required for an admission), notes → `POST /visits`.
- If the patient already has an active visit, the backend returns it (no duplicate). The panel says so and offers to change that visit's type and location (`PATCH /visits/{id}`).
- Then **link a pass card** to the visit (same check as everywhere: only a blank card is paired), or show the card already linked.

## Clinic setup (`src/features/admin-clinics/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/admin/clinics` (`?tab=`) | tabs by permission: `departments.view`, `billing.view`, `schedules.view` (menu: `departments.manage`) | `/departments`, `/practitioners`, `/appointment-fees`, `/schedule-exceptions` |
| `/admin/clinics/doctors/:id` | `departments.view` (profile: `departments.manage`; hours and leave: `schedules.manage` or own with `schedules.manage_own`) | `GET/PUT /practitioners/{id}`, `GET/POST /practitioners/{id}/schedules`, `PUT/DELETE /schedules/{id}`, `GET/POST /schedule-exceptions`, `DELETE /schedule-exceptions/{id}` |

- **Departments:** add, edit (default slot length, display order, active, shown on the public booking page). Delete only when there are no doctors (otherwise deactivate).
- **Doctors:** list by clinic; add a profile for an existing staff account (search by name or email) with clinic, title, specialty and online booking.
- **Doctor page:** profile; **weekly hours** Monday first (slot length or clinic default, patients per slot, optional start and end dates, pause), with overlap refusals shown on the field; **leave and extra clinics** (all day or timed, date ranges). Reminder: leave doesn't cancel booked appointments.
- **Hospital closures:** public holidays for everyone (`schedules.manage`).
- **Appointment prices:** rules by clinic, doctor and visit type; the most specific active rule wins; 0 = free. A duplicate active rule is refused on the amount. Changing a price never touches existing appointments. Read-only without `settings.manage_payments`.

## Settings (`src/features/admin-settings/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/admin/settings` (`?group=` selects the tab) | `settings.view` (super admin, hospital admin) | `GET /settings`, `GET/PUT /settings/{group}`, `POST /settings/mpesa/test`, `POST /settings/mpesa/rotate-callback-token`, `POST /settings/ai/test-claude`, `POST /settings/ai/test-speech` |

- **One tab per group the user may view,** as returned by `GET /settings`: hospital, appointments, registration, triage, visits, **laboratory**, **AI notes**, billing, M-Pesa, **pharmacy** (billing for drugs, payment timing, block checkout with a balance). Tab names are translated. The AI tab needs `settings.update` even to view. Arrow keys move between tabs.
- **Forms are drawn from the backend's schema** (`bool`, `int`, `decimal`, `enum`, `string`, `email`, `url`, `text`, with min/max and options), so new backend settings appear without front-end changes. Field labels and option text come from the backend in English (Q6).
- **Saves only the changed fields** (`PUT` is partial). It shows how many changes are unsaved, warns before leaving or switching tab, checks number ranges before sending, shows server 422 errors per field, and says "No changes to save" when nothing changed.
- **Secrets** (M-Pesa key, secret, passkey) are never shown or pre-filled. A saved one shows as "Saved (••••7890). Leave blank to keep". Typing replaces it, and **Clear the saved value** sends `null`.
- **Appointments → AI phone booking agent: access token** (`settings.update`; backend `6f6e0e1`):
  - shows the status: no token, active or expired, created, last used, expiry, and the service account (`ai-agent@gurunanak.system`, flagged if suspended);
  - **Generate token**, with an expiry of 1–730 days (default 365) or never;
  - **Rotate** needs a confirm, because the old token stops working at once and the agent disconnects until its `.env` is updated;
  - **Revoke** also needs a confirm.

  The new token is shown **once**, with **Copy** (or select-all where the browser has no clipboard, as on plain http), the variable the voice agent reads (`BACKEND_TOKEN`, team request V5) and the API base URL. It's kept only in the panel's memory and cleared on "I have copied it" or when leaving: never stored, logged or put in a URL. The panel sits below the save bar, outside the settings form. The token gives the agent only booking permissions (role `ai_agent`, see [roles.md](roles.md)).
- **M-Pesa:** shows the callback URL. **Test connection** checks the saved credentials with Safaricom (save first). **Rotate callback URL** needs a confirm step, because the old URL stops working immediately.
- **Laboratory:** "Require scanning the patient wristband before collecting samples" (backend `600859a`). Off by default. The lab screens that use it are not built yet.
- **AI notes:** master switch, Anthropic key, Claude model, Azure Speech key and region, default language (all from the backend schema; keys are secrets). A warning says that switching it on sends consultation audio to Azure and transcripts to Anthropic, outside the hospital network, and needs privacy sign-off first (T1). **Test Claude connection** and **Test Azure Speech connection** check the saved keys through our backend (save first). Results are shown in our own words by status: 422 = key rejected or not set, 503 = server can't reach the service, other = try again. The front end never calls Anthropic or Azure itself.
- **Read-only** when `can_update` is false: inputs disabled, no save bar, a lock on the tab.
- Every save is audited by the backend (`settings_changed`, secrets redacted).
- Bookings and new patients from the AI phone agent show as **"AI phone agent"** in *Booked via* and *Registered via* (`channel`/`source` `ai_agent`), and the patient list can filter by it.
- Accountants can view the billing group through the API but have no `settings.view`, so the screen is admin-only for now.

## Audit log (`src/features/admin-audit-logs/`)

| Route | Permission | Endpoints |
| --- | --- | --- |
| `/admin/audit-logs` | `audit_logs.view` | `GET /audit-logs` (event, tag, from/to, request_id, user_id, subject_type + subject_id, page) |

- Read-only. There are no edit or delete controls, because the backend has none.
- Filters stay in page state. The account screen links here with `?user_id=` ("Actions by this account") or `?subject_type=user&subject_id=` ("History of this account"). Both values are opaque ULIDs.
- "Details" expands one entry: before/after values per field, category, IP, request reference and device.
- Values can include an attempted email (failed sign-in) or a suspension reason. They are only shown on screen: never logged, and never put in a URL.
- Events the UI doesn't know yet show as "Other event" instead of breaking the list.

## Shared building blocks

| Piece | Use it for |
| --- | --- |
| `src/api/client.ts` | Every backend call: envelope, token, typed errors |
| `components/ApiErrorMessage.vue` | Translated error message plus request ID. Never shows response bodies |
| `components/StatusBadge.vue` | Coloured status label. Pass translated text |
| `domain/triage.ts`, `composables/useOpenTriage.ts` | Vital-sign ranges and checks, override-reason rule, tones; opening triage from an appointment |
| `components/QrScanInput.vue` | Card input: scanner (Enter), typed card number, camera (`qr-scanner`, lazy). Emits `scan` once per value |
| `components/QrLabelSheet.vue` (+ `qrLabels.ts`) | Printable QR label sheet: items `{ key, value, caption }`, layouts `card`, `sticker`, `thermal`. Draws SVG with `qrcode`, sets the print page size, emits `ready` |
| `components/ScanResultDialog.vue`, `CardStatusBadge.vue`, `LinkCardPanel.vue`, `ReplaceCardPanel.vue`, `PatientCardSection.vue` | Pass cards, see above. `domain/cards.ts` maps backend tag status to card state and decides when a record may open |
| `components/PatientBanner.vue` | Patient identity strip: name, sex, age, DOB, GNH number, optional visit/token. See Patients |
| `domain/appointments.ts` | Backend appointment statuses, tones, and how each `allowed_actions` entry maps to an endpoint (`check_in` → `check-in`, …). Display and wiring only, never transition rules |
| `components/SlotPicker.vue` | `v-model` slot start from `GET /availability` for a department ("any doctor", shows places left) or a doctor. One week at a time, never before today (Nairobi). `reload-key` forces a refresh after a 409 |
| `components/AppointmentStatusBadge.vue` | Appointment status with our translation, falling back to the backend's label |
| `i18n/format.ts` → `formatTime`, `hospitalToday` | Clinic times and "today" in Africa/Nairobi |
| `domain/phone.ts` | Kenyan mobile helpers (`normalizeKenyanPhone`, `formatKenyanPhone`), mirroring the backend's `PhoneNumber` |
| `i18n/format.ts` → `formatDate` | Calendar dates (DOB) without time-zone shifts |
| `domain/workflows.ts` | Visit, lab and theatre status lists, copied exactly from CLAUDE.md, plus display helpers (`statusTone`, `statusLabelKey`, `stepperModel`). **Display only:** what a user may do next comes from the API's `allowed_actions`, never from list order |
| `components/WorkflowStatusBadge.vue` | `<WorkflowStatusBadge workflow="lab" :status="order.status" />`: translated label and colour. Finished = green, `rejected` = red, unknown = amber with the raw value, so backend changes get noticed |
| `components/ProgressStepper.vue` | `<ProgressStepper workflow="visit" :status="visit.status" />`: where an item is up to. Visit inpatient statuses (`admitted` … `discharged`) show the inpatient path. `rejected` and unknown statuses show a message instead of guessed progress. `compact` prop for list rows. The current step is announced with `aria-current="step"` |
| `/dev/components` | Development-only gallery of the components above, using sample statuses. Not included in production builds |
| `components/PaginationControls.vue` | Previous / next for any list that returns `meta.pagination` |
| `composables/useUnsavedChangesGuard.ts` | Warns before leaving a form with unsaved changes |
| `i18n/format.ts` → `formatDateTime` | Dates in the user's language (`en-KE` / `sw-KE`) |
