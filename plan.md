---
title: "Comprehensive Plan: FreeRADIUS Monitoring, Management, and Configuration Console UI/UX"
author: "Product & UX Architecture Team"
date: "2026-07-31"
version: "1.0.0"
status: "Draft"
tags: [FreeRADIUS, UI/UX, Network Management, Product Design, SaaS]
---

# Comprehensive Plan: FreeRADIUS Console UI/UX

Designing a UI/UX for a FreeRADIUS management, monitoring, and configuration console is a complex but highly rewarding challenge. FreeRADIUS is incredibly powerful, but its native management relies on complex, hierarchical text files (e.g., `radiusd.conf`, `users`, `unlang` policies) and dense syslog outputs. 

The primary UX goal is **Complexity Reduction**: abstracting the underlying configuration files into intuitive, visual workflows while retaining deep, granular control for advanced administrators.

---

## Phase 1: User Personas & Needs Analysis

To design the right UX, we must understand who is logging in and what their primary objectives are.

| Persona | Primary Focus Areas | Key UX Needs |
| :--- | :--- | :--- |
| **Network Engineer** | NAS onboarding, VLAN assignment, routing policies, EAP/802.1X configs. | Fast device provisioning, clear visual mapping of network topology and routing. |
| **Identity / Security Admin** | User provisioning, MFA, certificate lifecycle (PKI), MAC authentication. | Intuitive PKI management, easy user-to-policy mapping, bulk operations. |
| **NOC / Tier 2 Support** | Real-time troubleshooting, viewing accounting data, parsing reject codes. | High-density data views, live log streaming, quick "auth test" tools. |

---

## Phase 2: Information Architecture (IA) & Navigation

The UI should follow a standard, predictable enterprise SaaS layout to minimize the learning curve.

### Global Layout Structure

#### Left Sidebar (Primary Navigation)
- **Dashboard:** High-level health, metrics, and cluster status.
- **Clients (NAS):** Switches, APs, VPN concentrators, and network devices.
- **Identity & Access:** Users, Groups, MAC addresses, and device profiles.
- **Policies & Routing:** Visual `unlang` builder, VLAN mapping, and routing rules.
- **Certificates (PKI):** CA, Server Certs, User Certs, and CRLs.
- **Troubleshooter:** Live logs, Auth testing, and session viewer.
- **Accounting:** SQL data, historical sessions, and data usage analytics.
- **System Settings:** Server clusters, DB connections, API keys, and RBAC.

#### Top Bar (Contextual & Global)
- **Global Search:** *(Crucial)* Search by Username, MAC Address, NAS IP, or Session ID.
- **Live Status Indicator:** Green/Yellow/Red dot showing overall cluster health.
- **Quick Actions:** "Test Authentication", "Restart Service", "Export Logs".

---

## Phase 3: Core Modules & UX Features

### 1. The Dashboard (Command Center)
> **UX Principle:** *Glanceability.* The NOC needs to know if the system is healthy in under 3 seconds.

- [x] **Auth Health:** Real-time line chart of `Access-Accept` vs. `Access-Reject`.
- [x] **Top Reject Reasons:** Pie chart (e.g., "Invalid Password", "Unknown User", "Certificate Expired").
- [x] **Active Sessions:** Gauge showing current concurrent connections.
- [x] **NAS Health:** List of NAS devices with latency and packet-loss indicators.

### 2. NAS / Client Management
> **UX Principle:** *Guided Onboarding.* Adding a new switch or AP should not require reading the manual.

- [x] **Add NAS Wizard:** Step-by-step form (IP/Subnet $\rightarrow$ Shared Secret $\rightarrow$ Supported Protocols $\rightarrow$ Default VLAN).
- [x] **Connectivity Test:** A "Ping & Auth Test" button that sends a mock `Access-Request` to verify the NAS is communicating correctly.
- [x] **Visual Topology:** A simple network map showing NAS devices and their linked RADIUS servers (for HA setups).

### 3. Identity & Access Management (IAM)
> **UX Principle:** *Contextual Data.* Don't make the user jump between tabs to understand a user's state.

- [x] **Unified User Profiles:** Clicking a user shows a timeline: Profile details $\rightarrow$ Recent Auth Attempts $\rightarrow$ Active Sessions $\rightarrow$ Assigned VLANs/Policies.
- [x] **Bulk Import/Export:** CSV/JSON upload for MAC-auth or batch user creation.
- [x] **Group-Based Policies:** Drag-and-drop interface to assign users to groups, which inherit specific RADIUS attributes (e.g., `Tunnel-Private-Group-Id` for VLANs).

### 4. Visual Policy Builder (The `unlang` Abstraction)
> **UX Principle:** *Progressive Disclosure.* Hide the complexity of `unlang` unless the user explicitly asks for it.

- [x] **Basic Mode:** Visual "If/Then/Else" flowchart builder. *(e.g., IF NAS IP = 10.0.0.5 AND User-Group = "Guest" THEN assign VLAN 20).*
- [x] **Advanced Mode:** Syntax-highlighted code editor with auto-complete and real-time validation for native `unlang` editing.
- [x] **Sandbox/Test:** A "Dry Run" button to test the policy against mock RADIUS packets before applying to the live cluster.

### 5. Certificate Management (PKI)
> **UX Principle:** *Demystifying Cryptography.* Make PKI accessible to network admins, not just security cryptographers.

- [x] **Visual Lifecycle:** Timelines showing when the Root CA, Server Cert, and Client Certs expire.
- [x] **Automated Renewal:** Toggle switches for Let's Encrypt / ACME integrations for server certs.
- [x] **User Cert Generator:** Generate and download `.p12` or `.pem` profiles for 802.1X TLS (EAP-TLS) authentication with a single click.

### 6. The Live Troubleshooter (Killer Feature)
> **UX Principle:** *Actionable Telemetry.* Turn raw logs into actionable insights.

- [x] **Parsed Live Logs:** Structured, color-coded table of RADIUS packets. Expandable rows show raw RADIUS attributes.
- [x] **Auth Simulator:** Built-in `radtest` UI. Select NAS, enter credentials, choose EAP method, and fire a test packet. Shows the exact step-by-step server decision tree.
- [x] **Session Killer:** Ability to send a CoA (Change of Authorization) or Disconnect message to a NAS to forcefully drop a stuck session.

---

## Phase 4: UI/UX Design Guidelines

- **Design System:** Use a clean, data-dense design system (e.g., AntDesign, Material-UI, or Carbon). Network admins prefer high information density over excessive whitespace.
- **Dark Mode:** **Mandatory.** NOC environments are often dimly lit, and dark mode reduces eye strain during long log-parsing sessions.
- **Color Coding:**
  - 🟢 **Green:** Access-Accept, Healthy, Online.
  - 🔴 **Red:** Access-Reject, Down, Critical Errors.
  - 🟡 **Yellow/Amber:** Access-Challenge (MFA pending), Warnings, Expiring Certs.
  - 🔵 **Blue/Gray:** Informational, Accounting data.
- **Error Handling:** Never show a generic "500 Error". If a config push fails, show *exactly* which line in the FreeRADIUS config caused the syntax error, pulled directly from the server's `stderr`.
- **Safe-Reload Mechanism:** When configs are changed, the UI must handle the `radiusd -s` (reload) gracefully, showing a progress bar and verifying that the service didn't crash post-reload.

---

## Phase 5: Technical Architecture to Support the UX

To make the UX seamless, the backend must abstract FreeRADIUS quirks.

1. **Database-Driven Configs:** Do not edit flat files directly via the UI. The UI should write to a centralized SQL database (PostgreSQL/MySQL), and FreeRADIUS should be configured to read from the DB (`sql` module). This prevents race conditions.
2. **WebSockets:** Essential for the Live Troubleshooter and Dashboard to stream logs and metrics without constant polling.
3. **API Layer:** A robust REST/GraphQL API that translates UI actions into FreeRADIUS configurations and `radclient` commands.
4. **Telemetry Ingestion:** Integrate with Prometheus/Telegraf to pull FreeRADIUS stats (via the `radiusd.conf` status server or SNMP) and feed them to the frontend charts.

---

## Phase 6: Implementation Roadmap

| Milestone | Timeline | Focus Areas | Primary Goal |
| :--- | :--- | :--- | :--- |
| **1. Read-Only & Monitoring** | Weeks 1-6 | Dashboard, Live Logs, Accounting, NAS Health. | Give NOC teams visibility without risking configuration breakages. |
| **2. Core Management** | Weeks 7-12 | NAS Onboarding, User/MAC Management, Basic SQL-backed config pushes. | Replace the need to SSH into the server and edit the `users` or `clients` files. |
| **3. Advanced Features** | Weeks 13-18 | Auth Simulator, Visual Policy Builder, Certificate Management. | Empower security admins to handle 802.1X and complex routing policies. |
| **4. Multi-Tenancy & API** | Weeks 19-24 | Role-Based Access Control (RBAC), API key generation, external integrations. | Achieve enterprise readiness and allow syncing with AD/Captive Portals. |

---

## Summary: The "Secret Sauce"

The success of this UI/UX hinges on the **Auth Simulator / Troubleshooter**. 

In the native FreeRADIUS world, debugging a failed 802.1X connection requires turning on debug mode (`radiusd -X`), reproducing the error, and reading thousands of lines of terminal output. If this UI can provide a clean, visual **"Decision Tree"** showing exactly *why* a packet was rejected (e.g., *"Hit Policy A $\rightarrow$ Checked SQL $\rightarrow$ Password Mismatch"*), it will transition from being just another management tool to an **indispensable operational asset** for network administrators.