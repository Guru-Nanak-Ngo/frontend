# Hospital System: Front End

Vue 3 + TypeScript + Vite + Pinia + Vue Router. See `CLAUDE.md` for project rules
and [`docs/`](docs/README.md) for setup, the API contract, roles and open questions.

## Setup

Requires Node 22.18+ or 24 LTS (see `.nvmrc`). Node 20 is too old for the test tooling (jsdom).

```sh
npm install
cp .env.example .env.local   # set VITE_API_BASE_URL
npm run dev
```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Type-check and production build |
| `npm run type-check` | `vue-tsc` only |
| `npm run lint` | oxlint + ESLint (auto-fix) |
| `npm run test:unit` | Vitest |

Deployment: `Procfile` (`web: node server.mjs`) serves `dist/` and forwards `/api` to the backend (`API_TARGET`), so no CORS is needed. See [`docs/deployment.md`](docs/deployment.md).

## Layout

```
src/
  api/          typed API client (endpoints from docs/api-contract.md)
  components/   shared components
  composables/  shared Vue composables (e.g. unsaved-changes guard)
  domain/       shared domain lists (visit, lab, theatre statuses from CLAUDE.md)
  features/     one folder per module
  stores/       Pinia stores
  i18n/         en.json, sw.json (all UI text)
  styles/       tokens.css (design tokens, placeholders) and base.css
```

Camera QR scanning uses `qr-scanner` (MIT), bundled and lazy-loaded.

The built app is fully self-contained: no CDN links, external fonts or
outside runtime calls.
