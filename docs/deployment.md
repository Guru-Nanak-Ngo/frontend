# Deployment

The front end is a static single-page app. The build (`npm run build`) writes it to `dist/`. In production, `serve` hosts it, as defined in the `Procfile`:

```
web: npx serve -s dist -l $PORT
```

- `serve` is a pinned dependency in `package.json`, so `npx` uses the installed copy. Nothing is downloaded at start-up, which suits the closed network.
- `-s` (single-page mode) answers every unknown path with `index.html`, so deep links like `/admin/users/01jd…` work after a reload.
- `-l $PORT` listens on the port the platform assigns.

## Heroku-style platforms (Heroku, Dokku, Render)

The Node buildpack runs `npm install`, then `npm run build` (type-check and Vite build), then starts the `web` process.

| Setting | Value | When it's used |
| --- | --- | --- |
| Node version | from `engines` in `package.json` (`^22.18.0 \|\| >=24.12.0`) | build |
| `VITE_API_BASE_URL` | the backend's full API URL, e.g. `https://<backend-host>/api/v1` | **build time**: Vite bakes it into the bundle |
| `PORT` | set by the platform | run time |

`DEV_API_TARGET` is for the local dev proxy only, and isn't used here.

## Current production (checked 2026-11-29)

| | Address |
| --- | --- |
| Front end | `https://nanak-web.techlup.co.ke` |
| Backend API | `https://nanak-api.techlup.co.ke/api/v1` (TLS certificate now valid) |

**Sign-in fails in production because of two settings.** Both are configuration, not code:

1. **Front end built without `VITE_API_BASE_URL`.** The bundle calls `/api/v1` on its own host, and `serve` answers with the app's HTML page. Since this change the app says "not connected to the hospital server" instead of a vague error. Fix on the front-end app, then **rebuild**, because Vite bakes the value in at build time:
   ```bash
   dokku config:set <frontend-app> VITE_API_BASE_URL=https://nanak-api.techlup.co.ke/api/v1
   dokku ps:rebuild <frontend-app>        # or push again to trigger a new build
   ```
   The deployed bundle was also older than `main` (no patients or reception screens), so a fresh deploy from `main` is needed anyway.
2. **Backend CORS only allows `http://localhost:5173`.** Browsers block calls from `https://nanak-web.techlup.co.ke` until the backend allows that origin. This is the **backend team's** setting (team-requests B10). Laravel caches its config at release, so rebuild after setting it:
   ```bash
   dokku config:set <backend-app> CORS_ALLOWED_ORIGINS=https://nanak-web.techlup.co.ke,http://localhost:5173
   dokku ps:rebuild <backend-app>
   ```

Check afterwards: open `https://nanak-web.techlup.co.ke`, sign in, and in the browser's network tab, login should go to `nanak-api.techlup.co.ke` and return `200`.

> The demo logins (password `password`) work on the production API. Don't enter real patient data until the backend turns demo data off (team-requests **B16**).

## Talking to the backend

`serve` only serves files. Unlike the Vite dev server, it **does not proxy `/api`**. Choose one setup:

1. **Separate hosts (simplest on Heroku-style platforms).**
   - Set `VITE_API_BASE_URL` to the backend's full URL before building.
   - The backend must allow the front end's origin: set `FRONTEND_URL` or `CORS_ALLOWED_ORIGINS` in the **backend's** environment (owned by the backend team).
2. **Same origin (preferred for the hospital's closed network).**
   - Put a reverse proxy (e.g. nginx) in front of both. It sends `/api/` to the backend and everything else to this app.
   - Keep `VITE_API_BASE_URL=/api/v1`. No CORS is needed.
   - This is open question Q4 in [open-questions.md](open-questions.md).

## Before going live

- **Backend demo data:** since backend `455c7e7`, every deploy seeds test data and resets demo logins (password `password`), production included, unless the backend sets `SEED_DEMO_DATA=false`. Never point the live front end at a backend with demo logins enabled (team-requests B16).

- The backend's hosted URL (`nanak-api.techlup.co.ke`) served a TLS certificate for a different name on 2026-11-28. Browsers will refuse API calls until that is fixed.
- Serve over HTTPS only. The session token sits in `sessionStorage` and is sent in the `Authorization` header.
- Check that the built bundle makes no outside calls: `grep -rhoE "https?://[^\"' ]+" dist | sort -u` should list only the backend URL (if set) and harmless namespace strings (w3.org, vuejs.org).
- Security headers (CSP, `X-Frame-Options`, cache rules for `index.html` versus hashed assets) are not configured yet. They could be added with a `serve.json` file; this needs an owner.

## Run the production build locally

```bash
npm run build
PORT=5199 npx serve -s dist -l $PORT    # http://localhost:5199
```

The local build calls `/api/v1` on its own origin, so API calls only work behind a proxy. For day-to-day work, use `npm run dev` (see [getting-started.md](getting-started.md)).
