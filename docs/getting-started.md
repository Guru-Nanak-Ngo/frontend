# Getting Started

## 1. Prerequisites

- Node 22.18+ or 24 LTS (see `.nvmrc`). Node 20 is too old for the test tooling.
- To run the backend locally: PHP 8.4, Composer and MySQL. Ask the backend team if you would rather use a shared dev server on the closed network.

## 2. Run the backend locally

From the `backend` repo (full steps are in `backend/docs/README.md`):

```bash
composer install
cp .env.example .env            # set DB_USERNAME / DB_PASSWORD
php artisan key:generate
mysql -u root -p -e "CREATE DATABASE gurunanak_hms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
php artisan migrate --seed      # roles, permissions, fictional demo users
php artisan serve               # http://localhost:8000
```

Check that it is up:

```bash
curl -H "Accept: application/json" http://localhost:8000/api/v1/status
```

CORS on the backend allows `FRONTEND_URL` (default `http://localhost:5173`, the Vite dev port). If you run Vite on another port, set `FRONTEND_URL` or `CORS_ALLOWED_ORIGINS` in the backend `.env`.

## 3. Run the front end

```bash
npm install
cp .env.example .env.local
npm run dev                     # http://localhost:5173
```

Set `VITE_API_BASE_URL` in `.env.local` to the backend's versioned base URL:

```
VITE_API_BASE_URL=http://localhost:8000/api/v1
```

> The default in `.env.example` is `/api`. That only works once a same-origin reverse proxy or a Vite dev proxy forwards `/api` to the backend. See [open-questions.md](open-questions.md) (Q4).

## 4. Demo logins (fictional, non-production only)

The backend seeder creates one account per role. Every password is `password`.

| Email | Backend role |
| --- | --- |
| `super.admin@gurunanak.test` | `super_admin` |
| `hospital.admin@gurunanak.test` | `hospital_admin` |
| `doctor@gurunanak.test` | `doctor` |
| `nurse@gurunanak.test` | `nurse` |
| `receptionist@gurunanak.test` | `receptionist` |
| `pharmacist@gurunanak.test` | `pharmacist` |
| `lab.technician@gurunanak.test` | `lab_technician` |
| `accountant@gurunanak.test` | `accountant` |
| `patient@gurunanak.test` | `patient` |

These are the agreed role keys (see [roles.md](roles.md)). A `supervisor` login will be added once the backend applies [backend-rbac-proposal.md](backend-rbac-proposal.md). Remember that a `patient` login can't use this web app.

The backend owns all seed and mock data. Don't add fixtures or mock patient data to this repo. Unit tests may use small inline objects, which must be obviously fictional.

## 5. Before you open a PR

```bash
npm run lint
npm run type-check
npm run test
```

- Branch name: `feature/<area>-<short-name>`. Commits: conventional (`feat:`, `fix:`, `docs:`, `chore:`).
- Add every new UI string to both `src/i18n/en.json` and `src/i18n/sw.json`.
- If you needed an endpoint or field that is missing, add it to `api-contract.md` under **Proposed** and tag the backend owner in the PR.
