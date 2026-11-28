# Deployment

The front end is a static single-page app built into `dist/` (`npm run build`). In production, **`server.mjs`** serves it **and forwards `/api` to the backend**, so the browser only ever talks to the front end's own address:

```
web: node server.mjs
```

```
browser ──► nanak-web.techlup.co.ke
              ├─ /api/*  ──► API_TARGET (default https://nanak-api.techlup.co.ke)
              └─ /*      ──► dist/ (the app; unknown paths get index.html for deep links)
```

- **No CORS needed and no backend change needed:** the browser never calls the API host directly.
- `server.mjs` uses only Node built-ins, with no dependencies (closed-network friendly). It sets `X-Forwarded-For/Proto/Host` for the backend, which trusts its proxy. It adds `X-Content-Type-Options`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer`. Hashed `/assets/*` are cached for a year and `index.html` is never cached. If the backend can't be reached, it answers with a JSON `502`.
- **Logs** show only method, path and status. Never query strings (search terms can be patient names) or bodies.
- Tests: `src/__tests__/server.spec.ts`.

## Settings (Heroku-style platforms: Dokku, Heroku, Render)

The Node buildpack runs `npm install` and `npm run build`, then starts `web`.

| Setting | Value | Notes |
| --- | --- | --- |
| `API_TARGET` | backend origin, e.g. `https://nanak-api.techlup.co.ke` | **Run time.** Optional: this is the default. Set it to point at another backend (staging, or the hospital's closed-network server) |
| `PORT` | set by the platform | run time |
| `VITE_API_BASE_URL` | **leave unset** (default `/api/v1`) | Build time. **Do not set it to the API's full URL in production**: the browser would then bypass the proxy and fail on CORS |
| Node version | from `engines` in `package.json` | build |

`DEV_API_TARGET` is for the local Vite dev server only.

## Current production (checked 2026-11-29)

| | Address |
| --- | --- |
| Front end | `https://nanak-web.techlup.co.ke` |
| Backend API | `https://nanak-api.techlup.co.ke/api/v1` (TLS certificate valid) |

**Production sign-in failed** because the old setup (`npx serve`) only served files: login went to the front end's own server, and the backend's CORS only allowed `http://localhost:5173`. Since `server.mjs`, **a normal redeploy from `main` fixes it**, with no settings to change:

```bash
# Dokku example: if a VITE_API_BASE_URL was set earlier, remove it, then deploy main.
dokku config:unset <frontend-app> VITE_API_BASE_URL
git push dokku main            # or: dokku ps:rebuild <frontend-app>
```

**Deployed build (checked 2026-11-29): older than `main`.** It has pass cards but not the Settings screen. Redeploy `main` to bring it up to date.

Check afterwards: sign in at `https://nanak-web.techlup.co.ke`. In the browser's network tab, login goes to `nanak-web.techlup.co.ke/api/v1/auth/login` and returns `200`.

> The demo logins (password `password`) work on the production API. Don't enter real patient data until the backend turns demo data off (team-requests **B16**).

## Closed network

On the hospital network, run the same `node server.mjs` behind the hospital's reverse proxy or on its own host, with `API_TARGET` set to the internal backend address. Nothing in the bundle calls the internet.

## Before going live

- **Backend demo data:** since backend `455c7e7`, every deploy seeds test data and resets demo logins (password `password`), production included, unless the backend sets `SEED_DEMO_DATA=false`. Never point the live front end at a backend with demo logins enabled (team-requests B16).

- Serve over HTTPS only (TLS ends at the platform's proxy in front of `server.mjs`). The session token sits in `sessionStorage` and is sent in the `Authorization` header.
- Check that the built bundle makes no outside calls: `grep -rhoE "https?://[^\"' ]+" dist | sort -u` should list only the backend URL (if set) and harmless namespace strings (w3.org, vuejs.org).
- A Content-Security-Policy is not set yet (the other security headers and cache rules are, in `server.mjs`). It needs an owner and testing.

## Run the production build locally

```bash
npm run build
PORT=5199 API_TARGET=http://localhost:8000 node server.mjs    # http://localhost:5199
```

Leave out `API_TARGET` to use the production API. For day-to-day work, use `npm run dev` (see [getting-started.md](getting-started.md)).
