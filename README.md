# FreeRADIUS Console — Web UI for Managing, Monitoring & Troubleshooting FreeRADIUS

> **A full-stack FreeRADIUS management console** with a live dashboard, real-time monitoring, RADIUS authentication simulator, and RADIUS server administration — powered by a Node.js + Express + WebSocket + SQLite backend and a React single-page application. Runs out of the box against a built-in simulated engine and connects to a **real FreeRADIUS server** over SSH or as a same-host install.

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white" alt="Node.js 18+">
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white" alt="React 18">
  <img src="https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white" alt="Express 4">
  <img src="https://img.shields.io/badge/WebSocket-realtime-4FC08D" alt="WebSocket real-time updates">
  <img src="https://img.shields.io/badge/SQLite-node%3A%3Asqlite-003B57?logo=sqlite&logoColor=white" alt="SQLite">
  <img src="https://img.shields.io/badge/tests-Playwright%20E2E%20%2B%20unit-2EAD33?logo=playwright&logoColor=white" alt="Playwright E2E + unit tests">
</p>

---

## Table of Contents

- [About](#about)
- [Key Features](#key-features)
- [Use Cases](#use-cases)
- [Tech Stack](#tech-stack)
- [Getting Started](#getting-started)
- [Connecting to a Real FreeRADIUS Server](#connecting-to-a-real-freeradius-server)
- [Tests](#tests)
- [Project Layout](#project-layout)
- [Contributing](#contributing)

---

## About

**FreeRADIUS Console** is a web-based management, monitoring and troubleshooting platform for [FreeRADIUS](https://freeradius.org/) — the world's most widely deployed open-source RADIUS server. It gives network administrators, ISPs, and enterprise IT teams a visual interface to manage **RADIUS authentication**, **AAA** (Authentication, Authorization, Accounting), NAS devices, policies, certificates, and user identities.

The console ships with a **mock/simulated FreeRADIUS engine** so the entire UI works with zero setup — no RADIUS server required. When you're ready, a built-in **real-server connector** transparently manages a live FreeRADIUS host:

- **SSH transport** — manage a remote FreeRADIUS server over SSH (key-based auth).
- **Same-host (local) transport** — install the console directly on the FreeRADIUS machine; no SSH needed.
- **Automatic fallback** — in `mock` mode every screen works against the simulated engine; in `real` mode the same screens drive the live server.

A **LIVE badge** appears in the top bar whenever the app is bound to a real FreeRADIUS server.

## Key Features

- **Dashboard** — live RADIUS authentication traffic chart, top reject reasons, active-sessions gauge, NAS health, and cluster status with real-time WebSocket updates.
- **Clients (NAS) Management** — step-by-step NAS add wizard, ping & auth connectivity tests, and a visual network topology map.
- **Identity & Access Management** — unified user profiles with full timelines (auth attempts → sessions → policies), CSV/JSON import & export, and drag-and-drop group assignment with RADIUS attributes.
- **Policies & Routing** — visual if/then/else rule builder plus advanced **unlang** mode, dry-run sandbox against mock packets, and live syntax validation.
- **Certificates (PKI)** — CA lifecycle management, auto-renew toggles, and one-click EAP-TLS client certificate generation (.p12/.pem).
- **RADIUS Troubleshooter** — parsed live log table with expandable raw RADIUS attributes, a `radtest`-style **auth simulator** with the full server decision tree, **CoA** (Change-of-Authorization) session killer, and a `radiusd` service console.
- **RADIUS Accounting** — KPI cards, daily usage charts, and filterable session history.
- **System Settings** — server cluster nodes, database connections, API keys, RBAC roles, and audit activity.
- **Global Search** — press `Ctrl+K` to search across users, MAC addresses, sessions, and NAS devices.

## Use Cases

- **Network administrators** — monitor RADIUS authentication in real time and troubleshoot Access-Rejections without SSH'ing into the server.
- **ISPs & MSPs** — manage subscriber authentication, accounting, and NAS devices from one web console.
- **Enterprises** — operate FreeRADIUS as a scalable AAA server with EAP-TLS certificate management and policy-based routing.
- **Developers** — use the built-in simulated engine for RADIUS testing and CI pipelines with no infrastructure required.

## Tech Stack

| Layer      | Technology |
| ---------- | ---------- |
| Frontend   | React 18, React Router, Vite (SPA) |
| Backend    | Node.js 18+, Express, WebSocket (`ws`) |
| Storage    | SQLite via built-in `node:sqlite` |
| E2E tests  | Playwright (API + browser UI) |
| Integration| `ssh`, `systemctl`, `radclient`, `freeradius -C` / `radiusd -C`, `ping`, `tail` |

## Getting Started

### Requirements

- Node.js 18+ (tested on Node 24)
- Windows / macOS / Linux

### Install dependencies

```sh
npm install
npm install --prefix client
```

### Start the backend (API + WebSocket + built SPA on port 4000)

```sh
npm run build --prefix client   # once, after UI changes
node server/src/index.js        # serves the built SPA at http://localhost:4000
```

### Dev mode with Vite HMR (port 5173, proxied to the API on 4000)

```sh
node server/src/index.js    # terminal 1
npm run dev --prefix client # terminal 2 -> http://localhost:5173
```

The SQLite database is created on first start in `server/data/radius.db`. Delete it to reset to the pristine seed.

## Connecting to a Real FreeRADIUS Server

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

For a VM-less smoke test of the real code paths, use `FR_EXEC=fake` (a simulated FreeRADIUS host).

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

## Project Layout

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

## Contributing

Bug reports and feature requests are welcome. Please open an issue or submit a pull request on GitHub.

---

<!-- SEO keywords: FreeRADIUS management console, FreeRADIUS web UI, RADIUS server monitoring, RADIUS authentication, AAA server, network access control, RADIUS dashboard, RADIUS accounting, NAS management, unlang editor, EAP-TLS certificates, radclient, CoA, FreeRADIUS admin panel -->
