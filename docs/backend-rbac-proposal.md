# Proposal for the Backend: Unified Roles

**For:** backend owner (`Guru-Nanak-Ngo/backend`)
**From:** front end, 2026-11-28
**Status:** Proposed. Not applied to the backend yet (checked `383ed6c`, 2026-11-29). Tracked as **B6** in [team-requests.md](team-requests.md).

The front end has adopted the ten roles in [roles.md](roles.md). The backend already has nine of them. This proposal adds the `supervisor` role and the permission modules the clinical screens will need. All existing keys stay the same, so nothing that works today breaks.

The permission names below are suggestions. Rename anything you like, then tell us so we can update [roles.md](roles.md).

---

## 1. `config/rbac.php`: add to `modules`

```php
        // --- proposed by front end (2026-11-28) ---
        'visits' => ['view', 'create', 'update'],                 // registration, queue, status changes (via allowed_actions)
        'vitals' => ['view', 'create', 'update'],                 // triage and ward vitals
        'patient_links' => ['view', 'create'],                    // flag possible duplicates and link records. No merge, by design
        'imaging' => ['view', 'create', 'update', 'record_results'],
        'theatre' => ['view', 'request', 'schedule', 'update'],
        'inventory' => ['view', 'create', 'update'],
        'shifts' => ['view', 'create', 'update', 'confirm_cover'],
```

## 2. `config/rbac.php`: add the `supervisor` role under `roles`

```php
        'supervisor' => [
            'label' => 'Supervisor',
            'description' => 'Theatre scheduling, inventory and shift cover. Confirms cover suggestions.',
            'permissions' => [
                'patients.view', 'appointments.view', 'visits.view',
                'theatre.*', 'inventory.*', 'shifts.*',
                'pharmacy.view', 'reports.view',
            ],
        ],
```

## 3. `config/rbac.php`: append to existing roles

| Role | Add to `permissions` |
| --- | --- |
| `hospital_admin` | nothing (`*.view` already covers the new modules) |
| `receptionist` | `'visits.view', 'visits.create', 'visits.update', 'patient_links.view', 'patient_links.create'` |
| `nurse` | `'vitals.*', 'visits.view', 'visits.update', 'patient_links.view', 'patient_links.create'` |
| `doctor` | `'visits.view', 'visits.update', 'vitals.view', 'imaging.view', 'imaging.create', 'theatre.view', 'theatre.request', 'patient_links.view'` |
| `lab_technician` | `'imaging.view', 'imaging.update', 'imaging.record_results'` |
| `accountant` | `'visits.view'` |
| `pharmacist`, `patient`, `super_admin` | nothing |

Then run `php artisan rbac:sync`.

## 4. Other backend changes

- **Demo user:** add `supervisor@gurunanak.test` (password `password`) to `DemoUserSeeder`, and give the role to some staff in `TestDataSeeder`.
- **Tests:** add cases to `tests/Feature/Policies/RoleMatrixTest.php`, for example:
  ```php
  'supervisor schedules theatre' => ['supervisor', 'theatre.schedule', true],
  'supervisor cannot prescribe' => ['supervisor', 'prescriptions.create', false],
  'receptionist flags duplicates' => ['receptionist', 'patient_links.create', true],
  'doctor cannot schedule theatre' => ['doctor', 'theatre.schedule', false],
  'lab technician records imaging' => ['lab_technician', 'imaging.record_results', true],
  ```
- **Docs:** add `SU` to the matrix in `docs/roles-permissions.md`. Change "React web app" to "Vue web app" in `docs/README.md`.

## 5. Rules the backend policies need to enforce

These can't be expressed as permissions alone:

1. **Doctor scope:** `visits`, `vitals` and `medical_records` for a doctor are limited to visits assigned to them or covered by them. Return `403` otherwise. Covering comes from a shift or cover record (`shifts.confirm_cover`), never from a temporary role.
2. **Flag, never merge:** there is no merge endpoint. `patient_links.create` records the link and the confirming user.
3. **Who confirmed:** every confirm action (duplicate link, drafted note, cover suggestion) stores the confirming user's ID, and the audit log keeps it.
4. **`patient` role on web:** the web app rejects users whose only role is `patient`. The API may serve them their `*_own` data for mobile and the voice agent.

## Questions for you

- Are you happy with these module names, or would you rather fold `imaging` into `lab_orders`?
- Should fee clearance (`fee_cleared` visit status) use `billing.update`, or a separate `visits.clear_fee` action?
