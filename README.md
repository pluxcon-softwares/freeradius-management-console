# FreeRADIUS Console

A full-stack management and monitoring console for FreeRADIUS, built with a **mock/simulated** FreeRADIUS engine (Node + Express + WebSocket + SQLite) and a React SPA. Authored from `plan.md` (personas, IA, and feature list).

## Features

- **Dashboard** — live auth traffic chart, top reject reasons, active-sessions gauge, NAS health, cluster status (WebSocket live updates)
- **Clients (NAS)** — step-by-step add wizard, ping & auth connectivity test, visual topology map
- **Identity & Access** — unified user profiles (timeline: auth attempts → sessions → policies), CSV import/export, drag-and-drop group assignment with RADIUS attributes
- **Policies & Routing** — visual if/then/else rule builder + advanced `unlang` mode, dry-run sandbox against mock packets, syntax validation
- **Certificates (PKI)** — CA card with lifecycle bars, auto-renew toggles, one-click user cert generator (.p12/.pem)
- **Troubleshooter** — parsed live log table (expandable rows show raw RADIUS attributes), `radtest`-style auth simulator with full server decision tree, CoA session killer, `radiusd` console
- **Accounting** — KPI cards, daily usage charts, filterable session history
- **System Settings** — server cluster nodes, database connections, API keys, RBAC roles + audit activity
- **Global search** — `Ctrl+K` search across users, MACs, sessions, and NAS devices

## Requirements

- Node.js 18+ (tested on Node 24)
- Windows / macOS / Linux

## Getting started

Install dependencies:

```sh
npm install
npm install --prefix client
```

Start the backend (API + WebSocket + built SPA on port 4000):

```sh
npm run build --prefix client   # once, after UI changes
node server/src/index.js        # serves the built SPA at http://localhost:4000
```

Dev mode with Vite HMR (port 5173, proxied to the API on 4000):

```sh
node server/src/index.js    # terminal 1
npm run dev --prefix client # terminal 2 -> http://localhost:5173
```

The SQLite database is created on first start in `server/data/radius.db`. Delete it to reset to the pristine seed.

## Tests

Playwright E2E suites (API + browser UI). The UI suite runs against the built SPA, so build first:

```sh
npm run test:e2e      # full suite (builds client, then runs all specs)
npm run test:e2e:api  # REST/WebSocket API tests only
npm run test:e2e:ui   # browser UI tests only
```

Tests use an isolated database (`e2e-test.db`) that is reset before each run.

## Layout

```
client/          React + Vite SPA
  src/pages/     Dashboard, NAS, Users, Policies, Certificates, Troubleshooter, Accounting, Settings
  src/components/ui.jsx, charts.jsx
server/          Node/Express mock FreeRADIUS engine
  src/engine.js  simulated auth engine, live traffic, sessions, CoA, service restart
  src/routes/    REST routers per module
  src/schema.js  SQLite schema (node:sqlite)
  src/seed.js    pristine seed data
e2e/             Playwright specs (api.spec.js, ui.spec.js) + global-setup
plan.md          the original feature plan this console implements
```
