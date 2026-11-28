# Front End Docs

Start here if you are new to the front end. Project rules are in [`../CLAUDE.md`](../CLAUDE.md). Read them first.

| Doc | What it covers |
| --- | --- |
| [status.md](status.md) | **Start here:** what's built, what's live in production, what's next, and what's waiting on other teams |
| [team-requests.md](team-requests.md) | **For the backend, voice-agent and lead teams:** what the front end needs from you, in priority order |
| [getting-started.md](getting-started.md) | Run the front end against a local copy of the backend |
| [api-contract.md](api-contract.md) | Endpoints the front end may call: what is **live** now and what is only **proposed** |
| [roles.md](roles.md) | The ten agreed roles, their permissions, and how permissions drive the UI |
| [backend-rbac-proposal.md](backend-rbac-proposal.md) | Copy-ready `config/rbac.php` changes for the backend team (adds `supervisor` and new modules) |
| [deployment.md](deployment.md) | Procfile, build settings, and how the deployed app reaches the backend |
| [features.md](features.md) | What each built screen does, who can use it, and which endpoints it calls |
| [open-questions.md](open-questions.md) | Decisions waiting on the backend owner or the team. Check it before building a feature |

## Related repositories

All of them live in the `Guru-Nanak-Ngo` GitHub organisation.

| Repo | Stack | State (2026-11-29) |
| --- | --- | --- |
| `backend` | Laravel (PHP 8.4), Sanctum tokens, spatie/laravel-permission | Auth, users and roles, audit logs, patients (registry, provisional/registered, SHA mock, merge), departments and schedules, appointments, visits, QR/RFID tags, payments (M-Pesa), settings, triage and vital signs. No lab, pharmacy, theatre or clinical notes yet |
| `mobile` | Expo / React Native | Expo starter template only |
| `voice-agent` | Python (Pipecat), ElevenLabs speech, Google Gemini | "Vinita" booking and survey agent for Kenya (English and Kiswahili), an extension on the hospital Asterisk PBX, with a live console that is off by default |
| `frontend` (this repo) | Vue 3 + TS + Vite + Pinia | Sign-in, reception board, booking, registration (duplicates, SHA, merge), patients, pass cards (scan, link, replace), staff accounts, roles, settings, audit log. See [status.md](status.md) |

The backend's own docs are in `backend/docs/` (`README.md`, `auth.md`, `users.md`, `roles-permissions.md`, `audit-logs.md`). If the backend docs and `api-contract.md` disagree, the backend docs describe what the server does **today**. Raise the difference in [open-questions.md](open-questions.md). Don't quietly code around it.

## Keeping docs current

- When the backend ships an endpoint, move it from **Proposed** to **Live** in `api-contract.md` and link the backend doc.
- When a question in `open-questions.md` is answered, record the answer and the date, then update the doc it affects.
- Docs never contain real patient data. Examples use the backend's fictional demo accounts only.
