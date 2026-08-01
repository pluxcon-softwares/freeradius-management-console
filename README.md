# FreeRADIUS Console

A full-stack management and monitoring console for FreeRADIUS. Ships with a **mock/simulated** FreeRADIUS engine (Node + Express + WebSocket + SQLite) so everything runs out of the box, and a **real-server connector** that transparently talks to a live FreeRADIUS host over SSH when configured. React SPA front end, authored from `plan.md`.

## Connecting to a real FreeRADIUS server

The backend runs in `mock` mode by default. Two ways to drive a real FreeRADIUS install:

**Option A — same host (no SSH).** Install the console directly on the FreeRADIUS machine (it just needs Node.js), then set `FR_MODE=real` and `FR_EXEC=local`. All commands (`systemctl`, `radiusd -C`, `tail`, `radclient`, `ping`) run locally. Run the app as root or set `FR_SUDO_PREFIX=sudo `:

```sh
FR_MODE=real FR_EXEC=local node server/src/index.js
```

**Option B — remote host over SSH.** Copy `server/.env.example` → `server/.env`, fill in `FR_SSH_HOST`, `FR_SSH_USER`, `FR_SSH_KEY` (recommended) or password, `FR_RADIUS_SECRET`, and adjust `FR_SERVICE_NAME` / `FR_RADIUS_LOG` if your distro differs (Debian/Ubuntu `freeradius` vs RHEL `radiusd`). Set `FR_MODE=real`:

```sh
FR_MODE=real FR_EXEC=ssh node server/src/index.js
```

In `real` mode these features hit the live server (falling back to the mock automatically in `mock` mode):

- **Service status / restart / config check** — `systemctl status radiusd`, `radiusd -C` validation (restart is refused if the config is invalid), `systemctl restart`
- **Live logs** — tails `radius.log` over SSH into the Troubleshooter live feed
- **Auth Simulator** — sends a real `radclient` `Access-Request` and parses the actual response
- **NAS connectivity test** — real `ping`

The topbar shows a **LIVE** badge when the app is bound to a real server. For a VM-less smoke test of the real code paths, use `FR_EXEC=fake` (a simulated FreeRADIUS host).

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

Server unit tests (connector parsing + real-mode orchestration, via Node's built-in test runner):

```sh
npm test --prefix server
```

## Layout

```
client/          React + Vite SPA
  src/pages/     Dashboard, NAS, Users, Policies, Certificates, Troubleshooter, Accounting, Settings
  src/components/ui.jsx, charts.jsx
server/          Node/Express mock FreeRADIUS engine + real-server connector
  src/engine.js  simulated auth engine, live traffic, sessions, CoA, service restart
  src/radius/    connector (ssh.js transport, fake.js simulated VM, parsers.js, connector.js)
  src/routes/    REST routers per module
  src/schema.js  SQLite schema (node:sqlite)
  src/seed.js    pristine seed data
  test/          connector + parser unit tests (node --test)
e2e/             Playwright specs (api.spec.js, ui.spec.js) + global-setup
plan.md          the original feature plan this console implements
```
