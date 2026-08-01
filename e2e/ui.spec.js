import { test, expect } from '@playwright/test';

const NAV_ITEMS = ['Dashboard', 'Troubleshooter', 'Accounting', 'Clients (NAS)', 'Identity & Access', 'Policies & Routing', 'Certificates (PKI)', 'System Settings'];

test.describe('App shell & navigation', () => {
  test('sidebar and topbar render with all modules', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.brand-name')).toContainText('RADIUS Console');
    for (const item of NAV_ITEMS) {
      await expect(page.locator('.side-nav')).toContainText(item);
    }
    await expect(page.locator('.search-btn')).toBeVisible();
    await expect(page.locator('.status-pill', { hasText: 'Running' })).toBeVisible();
    await expect(page.locator('.status-pill', { hasText: 'sessions' })).toBeVisible();
  });

  test('navigation works for every module', async ({ page }) => {
    await page.goto('/');
    const routes = [
      ['Troubleshooter', 'Troubleshooter'],
      ['Accounting', 'Accounting'],
      ['Clients (NAS)', 'Clients (NAS)'],
      ['Identity & Access', 'Identity & Access'],
      ['Policies & Routing', 'Policies & Routing'],
      ['Certificates (PKI)', 'Certificates (PKI)'],
      ['System Settings', 'System Settings'],
    ];
    for (const [nav, heading] of routes) {
      await page.locator('.nav-item', { hasText: nav }).click();
      await expect(page.locator('.page-head h1')).toContainText(heading);
    }
    await page.locator('.nav-item', { hasText: 'Dashboard' }).click();
    await expect(page.locator('.page-head h1')).toContainText('Dashboard');
  });

  test('quick actions: Test Authentication jumps to simulator', async ({ page }) => {
    await page.goto('/');
    await page.locator('button.tb-btn.primary', { hasText: 'Test Authentication' }).click();
    await expect(page.locator('.page-head h1')).toContainText('Troubleshooter');
    await expect(page.locator('h3', { hasText: 'Auth Simulator' })).toBeVisible();
    await expect(page.locator('button', { hasText: 'Fire Test Packet' })).toBeVisible();
  });

  test('browser WebSocket connects to live feed', async ({ page }) => {
    await page.goto('/');
    const hello = await page.evaluate(() => new Promise((resolve, reject) => {
      const ws = new WebSocket('ws://localhost:4000/ws');
      ws.onmessage = (e) => { resolve(e.data); ws.close(); };
      ws.onerror = () => reject(new Error('ws error'));
      setTimeout(() => reject(new Error('ws timeout')), 6000);
    }));
    expect(hello).toContain('"type":"hello"');
    expect(hello).toContain('"service":"running"');
  });
});

test.describe('Dashboard', () => {
  test('KPI cards and charts render', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('Dashboard');
    await expect(page.locator('.card.kpi h3', { hasText: 'Active Sessions' })).toBeVisible();
    await expect(page.locator('.card.kpi h3', { hasText: 'Auth Accept Rate' })).toBeVisible();
    await expect(page.locator('.card.kpi h3', { hasText: 'Service Uptime' })).toBeVisible();
    await expect(page.locator('.card h3', { hasText: 'Auth Health' })).toBeVisible();
    await expect(page.locator('.card h3', { hasText: 'Top Reject Reasons' })).toBeVisible();
    await expect(page.locator('.card h3', { hasText: 'NAS Health' })).toBeVisible();
    await expect(page.locator('.card h3', { hasText: 'Active Sessions Gauge' })).toBeVisible();

    await expect.poll(async () => Number(await page.locator('.card.kpi .stat').first().textContent())).toBeGreaterThanOrEqual(0);

    const svgs = await page.locator('.card svg').count();
    expect(svgs).toBeGreaterThanOrEqual(3);

    await expect(page.locator('table.tbl tbody tr').first()).toBeVisible();
    const nasRows = await page.locator('table.tbl tbody tr').count();
    expect(nasRows).toBeGreaterThanOrEqual(1);
  });

  test('live stats update via WebSocket', async ({ page, request }) => {
    await page.goto('/');
    const card = page.locator('.card.kpi', { hasText: 'Active Sessions' });
    await expect(card.locator('.stat')).not.toHaveText('–');
    const sessions = await (await request.get('/api/troubleshooter/sessions?status=active')).json();
    if (sessions.length === 0) return;
    const before = await card.locator('.stat').textContent();
    await request.post(`/api/troubleshooter/sessions/${sessions[0].acct_session_id}/disconnect`, {});
    await expect.poll(async () => card.locator('.stat').textContent()).not.toBe(before);
  });
});

test.describe('Global search', () => {
  test('Ctrl+K opens search, finds user, opens profile', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.search-btn')).toBeVisible();
    await page.keyboard.press('Control+k');
    await expect(page.locator('.modal', { hasText: 'Global Search' })).toBeVisible();
    await page.locator('.modal input').fill('jdoe');
    await expect(page.locator('.sr-item', { hasText: 'jdoe' }).first()).toBeVisible();
    await page.locator('.sr-item', { hasText: 'jdoe' }).first().click();
    await expect(page.locator('.m-head h2')).toContainText('Unified Profile');
    await expect(page.locator('.modal', { hasText: 'Activity Timeline' })).toBeVisible();
  });
});

test.describe('NAS / Clients', () => {
  test('list renders seeded devices', async ({ page }) => {
    await page.goto('/nas');
    await expect(page.locator('.page-head h1')).toContainText('Clients (NAS)');
    await expect(page.locator('table.tbl tbody tr').first()).toBeVisible();
    const rows = await page.locator('table.tbl tbody tr').count();
    expect(rows).toBeGreaterThanOrEqual(10);
    await expect(page.locator('table.tbl', { hasText: 'Core Switch A' })).toBeVisible();
  });

  test('add NAS wizard end-to-end + remove', async ({ page }) => {
    const name = `E2E-SW-${Date.now()}`;
    await page.goto('/nas');
    await page.locator('button', { hasText: 'Add NAS' }).click();
    await expect(page.locator('.modal', { hasText: 'Step 1 of 4' })).toBeVisible();

    await page.locator('.modal input[placeholder="e.g. Access Switch FL4"]').fill(name);
    await page.locator('.modal input.mono').first().fill('10.99.8.8');
    await page.locator('.modal button', { hasText: 'Continue' }).click();

    await expect(page.locator('.modal', { hasText: 'Step 2 of 4' })).toBeVisible();
    await page.locator('.modal input.mono').first().fill('e2e-secret');
    await page.locator('.modal button', { hasText: 'Continue' }).click();

    await expect(page.locator('.modal', { hasText: 'Step 3 of 4' })).toBeVisible();
    await page.locator('.modal button', { hasText: 'Continue' }).click();

    await expect(page.locator('.modal', { hasText: 'Step 4 of 4' })).toBeVisible();
    await expect(page.locator('.modal', { hasText: name })).toBeVisible();
    await page.locator('.modal button', { hasText: 'Save NAS Client' }).click();

    await expect(page.locator('.toast')).toContainText('NAS client added');
    const row = page.locator('table.tbl tbody tr', { hasText: name });
    await expect(row).toBeVisible();

    await row.click();
    await expect(page.locator('.modal .m-head h2')).toContainText(name);
    await page.locator('.modal button', { hasText: 'Remove' }).click();
    await expect(page.locator('table.tbl tbody tr', { hasText: name })).toHaveCount(0);
  });

  test('connectivity test runs from detail', async ({ page }) => {
    await page.goto('/nas');
    await page.locator('table.tbl tbody tr', { hasText: 'Core Switch A' }).click();
    await expect(page.locator('.modal', { hasText: 'Ping & Auth Test' })).toBeVisible();
    await page.locator('.modal button', { hasText: 'Ping & Auth Test' }).click();
    await expect(page.locator('.modal', { hasText: 'Access-Accept' }).first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.modal', { hasText: 'ping' }).first()).toBeVisible();
  });

  test('topology view renders map', async ({ page }) => {
    await page.goto('/nas');
    await page.locator('.tab', { hasText: 'Topology' }).click();
    await expect(page.locator('svg')).toBeVisible();
    await expect(page.locator('svg')).toContainText('radius1');
    await expect(page.locator('svg')).toContainText('Core Switch A');
  });
});

test.describe('Identity & Access', () => {
  test('user table + unified profile timeline', async ({ page }) => {
    await page.goto('/users');
    await expect(page.locator('.page-head h1')).toContainText('Identity & Access');
    await expect(page.locator('table.tbl tbody tr').first()).toBeVisible();
    const rows = await page.locator('table.tbl tbody tr').count();
    expect(rows).toBeGreaterThanOrEqual(15);

    await page.locator('table.tbl tbody tr', { hasText: 'jdoe' }).first().click();
    await expect(page.locator('.m-head h2')).toContainText('Unified Profile');
    await expect(page.locator('.modal', { hasText: 'Activity Timeline' })).toBeVisible();
    await expect(page.locator('.modal', { hasText: 'Recent Auth Attempts' })).toBeVisible();
    await expect(page.locator('.modal', { hasText: 'Assigned Policies' })).toBeVisible();
  });

  test('create user via form', async ({ page }) => {
    const username = `e2e-ui-${Date.now()}`;
    await page.goto('/users');
    await page.locator('button', { hasText: 'New User' }).click();
    await page.locator('.modal input.mono').first().fill(username);
    await page.locator('.modal button.btn.primary', { hasText: 'Save' }).click();
    await expect(page.locator('.toast')).toContainText('User created');
    const row = page.locator('table.tbl tbody tr', { hasText: username });
    await expect(row).toBeVisible();
  });

  test('groups tab lists groups with attributes', async ({ page }) => {
    await page.goto('/users');
    await page.locator('.tab', { hasText: 'Groups' }).click();
    await expect(page.locator('.card', { hasText: 'Corporate' }).first()).toBeVisible();
    await expect(page.locator('.card', { hasText: 'Tunnel-Private-Group-Id = 100' }).first()).toBeVisible();
  });

  test('user export CSV downloads', async ({ page }) => {
    await page.goto('/users');
    const downloadPromise = page.waitForEvent('download');
    await page.locator('a', { hasText: 'Export CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('users.csv');
  });
});

test.describe('Policies & Routing', () => {
  test('policy editor + dry run sandbox', async ({ page }) => {
    await page.goto('/policies');
    await expect(page.locator('.page-head h1')).toContainText('Policies & Routing');
    const cards = page.locator('.grid.c3 .card');
    await expect(cards.first()).toBeVisible();
    expect(await cards.count()).toBeGreaterThanOrEqual(3);

    await cards.first().click();
    await expect(page.locator('.modal .m-head h2')).toContainText('Edit Policy');
    await expect(page.locator('.modal', { hasText: 'Visual Rules' })).toBeVisible();

    await page.locator('.modal button', { hasText: 'Dry Run' }).click();
    await expect(page.locator('.modal', { hasText: 'Dry Run Sandbox' })).toBeVisible();
    await page.locator('.modal button', { hasText: 'Run Dry Run' }).click();
    await expect(page.locator('.modal', { hasText: 'Verdict:' })).toBeVisible();
    await expect(page.locator('.modal', { hasText: 'matched' }).first()).toBeVisible();
    await expect(page.locator('.modal', { hasText: 'Tunnel-Private-Group-Id' })).toBeVisible();
  });

  test('new policy add rule flow', async ({ page }) => {
    await page.goto('/policies');
    await page.locator('button', { hasText: 'New Policy' }).click();
    await expect(page.locator('.modal', { hasText: 'Visual Rules' })).toBeVisible();
    await page.locator('.modal input.input').first().fill(`E2E Policy ${Date.now()}`);
    await page.locator('.modal button', { hasText: 'Add Rule' }).click();
    await expect(page.locator('.modal', { hasText: 'assign_vlan' }).first()).toBeVisible();
    await page.locator('.modal button.btn.primary', { hasText: 'Create' }).click();
    await expect(page.locator('.toast')).toContainText('Policy saved');
  });

  test('advanced mode: live unlang validation + autocomplete', async ({ page }) => {
    await page.goto('/policies');
    await page.locator('button', { hasText: 'New Policy' }).click();
    await page.locator('.modal button', { hasText: 'Advanced (unlang)' }).click();
    const editor = page.locator('.modal .code-editor');
    await expect(editor).toBeVisible();

    await editor.fill('policy e2e {\n    if (User-Name\n        update reply {\n        }\n}');
    await expect(page.locator('.modal', { hasText: 'errors' })).toBeVisible();

    await editor.fill('policy e2e {\n    update reply {\n        Tunnel-Type = 13\n    }\n}');
    await expect(page.locator('.modal', { hasText: 'Syntax valid' })).toBeVisible();

    await editor.fill('update');
    await expect(page.locator('.ac-list .ac-item', { hasText: 'update reply {' })).toBeVisible();
    await page.locator('.ac-list .ac-item', { hasText: 'update reply {' }).click();
    await expect(editor).toHaveValue(/update reply \{/);
  });

  test('save & reload restarts service with progress + health verification', async ({ page }) => {
    await page.goto('/policies');
    const reloadBtn = page.locator('button', { hasText: 'Save & Reload' });
    await expect(reloadBtn).toBeEnabled();
    await reloadBtn.click();
    await expect(reloadBtn).toBeDisabled();
    await expect(page.locator('.bar-track')).toBeVisible();
    await expect(page.locator('.toast')).toContainText('radiusd reloaded cleanly', { timeout: 15000 });
    await expect(reloadBtn).toBeEnabled();
    await expect(page.locator('.status-pill', { hasText: /running/i })).toContainText(/running/i);
  });
});

test.describe('Certificates (PKI)', () => {
  test('CA card + lifecycle bars render', async ({ page }) => {
    await page.goto('/certificates');
    await expect(page.locator('.page-head h1')).toContainText('Certificates (PKI)');
    const caCard = page.locator('.card', { hasText: 'Certificate Authority' });
    await expect(caCard).toBeVisible();
    await expect(caCard).toContainText('ACME Root CA');
    await expect(page.locator('table.tbl tbody tr').first()).toBeVisible();
    const rows = await page.locator('table.tbl tbody tr').count();
    expect(rows).toBeGreaterThanOrEqual(8);
    await expect(page.locator('table.tbl', { hasText: 'radius.acme.net' })).toBeVisible();
  });

  test('generate user cert modal flow', async ({ page }) => {
    await page.goto('/certificates');
    await page.locator('button', { hasText: 'Generate User Cert' }).click();
    await expect(page.locator('.modal', { hasText: 'Generate 802.1X User Certificate' })).toBeVisible();
    await page.locator('.modal input.mono').first().fill('e2e-ui-cert-user');
    await page.locator('.modal button.btn.primary', { hasText: 'Generate' }).click();
    await expect(page.locator('.modal', { hasText: 'Certificate issued' })).toBeVisible();
    await expect(page.locator('.modal', { hasText: '.p12' })).toBeVisible();
  });

  test('auto-renew toggle persists', async ({ page }) => {
    await page.goto('/certificates');
    const row = page.locator('table.tbl tbody tr', { hasText: 'radius2.acme.net' });
    const toggle = row.locator('.switch');
    const wasOn = (await toggle.getAttribute('class')).includes('on');
    await toggle.click();
    await expect(page.locator('.toast')).toContainText('Auto-renewal');
    await expect.poll(async () => (await row.locator('.switch').getAttribute('class')).includes('on')).toBe(!wasOn);
  });
});

test.describe('Troubleshooter', () => {
  test('live log table streams new packets', async ({ page }) => {
    await page.goto('/troubleshooter');
    await expect(page.locator('h1')).toContainText('Troubleshooter');
    await expect(page.locator('.badge', { hasText: 'live' })).toBeVisible();
    await expect(page.locator('table.tbl tbody tr .badge').first()).toBeVisible();
    const firstRow = page.locator('table.tbl tbody tr').first();
    const before = await firstRow.textContent();
    await expect.poll(async () => firstRow.textContent()).not.toBe(before);
  });

  test('expandable rows show raw RADIUS attributes', async ({ page }) => {
    await page.goto('/troubleshooter');
    const row = page.locator('table.tbl tbody tr').first();
    await expect(row.locator('.badge').first()).toBeVisible();
    await row.click();
    await expect(page.locator('text=RAW RADIUS ATTRIBUTES')).toBeVisible();
  });

  test('auth simulator shows decision tree for accept', async ({ page }) => {
    await page.goto('/troubleshooter');
    await page.locator('.tab', { hasText: 'Auth Simulator' }).click();
    await page.locator('input.mono').first().fill('jdoe');
    await page.locator('button', { hasText: 'Fire Test Packet' }).click();
    await expect(page.locator('.modal, .card', { hasText: 'Access-Accept' }).first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=SERVER DECISION TREE')).toBeVisible();
    await expect(page.locator('text=Password verification')).toBeVisible();
    await expect(page.locator('text=Access-Accept attributes')).toBeVisible();
  });

  test('auth simulator rejects bad password with decision trail', async ({ page }) => {
    await page.goto('/troubleshooter');
    await page.locator('.tab', { hasText: 'Auth Simulator' }).click();
    await page.locator('input.mono').first().fill('jsmith');
    await page.locator('input[type=password]').fill('wrong-password');
    await page.locator('button', { hasText: 'Fire Test Packet' }).click();
    await expect(page.locator('.modal, .card', { hasText: 'Access-Reject' }).first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Invalid Password')).toBeVisible();
  });

  test('session killer sends CoA Disconnect', async ({ page }) => {
    await page.goto('/troubleshooter');
    await page.locator('.tab', { hasText: 'Sessions' }).click();
    const firstKill = page.locator('button', { hasText: 'CoA Drop' }).first();
    await expect(firstKill).toBeVisible();
    page.on('dialog', d => d.accept());
    await firstKill.click();
    await expect(page.locator('.toast').first()).toContainText('Disconnect-Request sent');
  });

  test('radiusd console shows restart sequence', async ({ page }) => {
    await page.goto('/troubleshooter');
    await page.locator('.tab', { hasText: 'radiusd Console' }).click();
    await expect(page.locator('.log-console')).toBeVisible();
    await page.locator('button.tb-btn', { hasText: 'Restart Service' }).click();
    await expect(page.locator('.log-console')).toContainText('Ready to process requests', { timeout: 15000 });
  });
});

test.describe('Accounting', () => {
  test('KPIs, charts and session history render', async ({ page }) => {
    await page.goto('/accounting');
    await expect(page.locator('h1')).toContainText('Accounting');
    await expect(page.locator('.card', { hasText: 'Total Sessions' })).toBeVisible();
    await expect(page.locator('.card', { hasText: 'Active Now' })).toBeVisible();
    await expect(page.locator('.card', { hasText: 'Total Data' })).toBeVisible();
    await expect(page.locator('.card', { hasText: 'Daily Data Usage' })).toBeVisible();
    await expect(page.locator('table.tbl tbody tr').first()).toBeVisible();
    const rows = await page.locator('table.tbl tbody tr').count();
    expect(rows).toBeGreaterThanOrEqual(1);
    await expect(page.locator('table.tbl', { hasText: 'Session ID' })).toBeVisible();
  });

  test('session filter by status', async ({ page }) => {
    await page.goto('/accounting');
    await page.locator('select.input').last().selectOption('active');
    await expect.poll(async () => (await page.locator('table.tbl tbody tr').count())).toBeGreaterThanOrEqual(0);
    const badges = await page.locator('table.tbl tbody .badge.green').count();
    const rows = await page.locator('table.tbl tbody tr').count();
    expect(badges).toBeGreaterThanOrEqual(rows > 0 ? 1 : 0);
  });
});

test.describe('System Settings', () => {
  test('cluster nodes render with health data', async ({ page }) => {
    await page.goto('/settings');
    await expect(page.locator('h1')).toContainText('System Settings');
    await expect(page.locator('h3', { hasText: 'Server Cluster' })).toBeVisible();
    await expect(page.locator('table.tbl', { hasText: 'radius1' })).toBeVisible();
    await expect(page.locator('table.tbl', { hasText: 'radius-legacy' })).toBeVisible();
    await expect(page.locator('.card', { hasText: 'Heartbeat' })).toBeVisible();
  });

  test('all settings tabs work', async ({ page }) => {
    await page.goto('/settings');
    await page.locator('.tab', { hasText: 'Databases' }).click();
    await expect(page.locator('h3', { hasText: 'Database Connections' })).toBeVisible();
    await expect(page.locator('table.tbl', { hasText: 'Primary Auth DB' })).toBeVisible();

    await page.locator('.tab', { hasText: 'API Keys' }).click();
    await expect(page.locator('h3', { hasText: 'API Keys' })).toBeVisible();
    await expect(page.locator('table.tbl', { hasText: 'Captive Portal Sync' })).toBeVisible();

    await page.locator('.tab', { hasText: 'RBAC & Audit' }).click();
    await expect(page.locator('h3', { hasText: 'Roles (RBAC)' })).toBeVisible();
    await expect(page.locator('h3', { hasText: 'Audit Activity' })).toBeVisible();
    await expect(page.locator('text=policy.update')).toBeVisible();

    await page.locator('.tab', { hasText: 'Telemetry' }).click();
    await expect(page.locator('h3', { hasText: 'Telemetry & Integrations' })).toBeVisible();
  });

  test('generate API key flow', async ({ page }) => {
    await page.goto('/settings');
    await page.locator('.tab', { hasText: 'API Keys' }).click();
    await page.locator('button', { hasText: 'Generate Key' }).click();
    await page.locator('.modal input.input').fill(`e2e-key-${Date.now()}`);
    await page.locator('.modal button.btn.primary', { hasText: 'Generate' }).click();
    await expect(page.locator('.modal', { hasText: 'Key generated' })).toBeVisible();
    await expect(page.locator('.modal .mono', { hasText: 'fr_' })).toBeVisible();
  });

  test('telemetry tab shows Prometheus scrape preview', async ({ page }) => {
    await page.goto('/settings');
    await page.locator('.tab', { hasText: 'Telemetry' }).click();
    await expect(page.locator('.card input.mono.flex1')).toHaveValue(/\/metrics$/);
    await expect(page.locator('.log-console')).toContainText('freeradius_accepts_total');
    await expect(page.locator('.log-console')).toContainText('freeradius_up');
  });
});
