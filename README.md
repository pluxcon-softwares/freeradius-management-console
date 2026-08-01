# FreeRADIUS Console

A full-stack management and monitoring console for FreeRADIUS. Ships with a **mock/simulated** FreeRADIUS engine (Node + Express + WebSocket + SQLite) so everything runs out of the box, and a **real-server connector** that transparently talks to a live FreeRADIUS host over SSH when configured. React SPA front end, authored from `plan.md`.

## Connecting to a real FreeRADIUS server

The backend runs in `mock` mode by default. Two ways to drive a real FreeRADIUS install:

**Option A — same host (no SSH) — recommended.** Install the console directly on the FreeRADIUS machine:

1. Install Node.js 18+ (`apt install nodejs` on Debian/Ubuntu) and the RADIUS client tools (`apt install freeradius-utils` provides `radclient`).
2. Copy this repo onto the server (e.g. `/opt/freeradius-console`), then `npm install` and `npm run build --prefix client`.
3. Deploy as a systemd service: copy `server/freeradius-console.service.example` → `/etc/systemd/system/freeradius-console.service`, set `FR_SERVICE_NAME=freeradius`/`FR_BIN=freeradius` for Debian (or `radiusd` for RHEL), set `FR_RADIUS_SECRET`, then `systemctl enable --now freeradius-console`.
4. For ad-hoc runs instead of systemd:

```sh
cd /opt/freeradius-console
FR_MODE=real FR_EXEC=local FR_SERVICE_NAME=freeradius FR_BIN=freeradius FR_RADIUS_SECRET=yoursecret node server/src/index.js
```

Run as root (or a user with passwordless sudo via `FR_SUDO_PREFIX=sudo `). The Auth Simulator sends its request to `127.0.0.1:1812`, so `FR_RADIUS_SECRET` must match the secret for `127.0.0.1` in `clients.conf`.

**Option B — remote host over SSH.** Copy `server/.env.example` → `server/.env`, fill in `FR_SSH_HOST`, `FR_SSH_USER`, `FR_SSH_KEY` (recommended) or password, `FR_RADIUS_SECRET`, and adjust `FR_SERVICE_NAME` / `FR_BIN` / `FR_RADIUS_LOG` if your distro differs (Debian/Ubuntu `freeradius` vs RHEL `radiusd`). Set `FR_MODE=real`:

```sh
FR_MODE=real FR_EXEC=ssh node server/src/index.js
```

In `real` mode these features hit the live server (falling back to the mock automatically in `mock` mode):

- **Service status / restart / config check** — `systemctl status <service>`, `<bin> -C` validation (restart is refused if the config is invalid), `systemctl restart`
- **Live logs** — tails `radius.log` into the Troubleshooter live feed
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
