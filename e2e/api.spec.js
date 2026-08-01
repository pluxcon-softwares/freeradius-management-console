import { test, expect } from '@playwright/test';

const uniq = (p) => `${p}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

test.describe('System health & bootstrap', () => {
  test('health endpoint reports service running', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.service).toBe('running');
    expect(body.mode).toBe('mock');
    expect(typeof body.activeSessions).toBe('number');
  });

  test('seeded data is present across modules', async ({ request }) => {
    expect((await (await request.get('/api/nas')).json()).length).toBeGreaterThanOrEqual(10);
    expect((await (await request.get('/api/users')).json()).length).toBeGreaterThanOrEqual(15);
    expect((await (await request.get('/api/policies')).json()).length).toBeGreaterThanOrEqual(3);
    expect((await (await request.get('/api/certificates')).json()).length).toBeGreaterThanOrEqual(8);
    expect((await (await request.get('/api/groups')).json()).length).toBeGreaterThanOrEqual(5);
    expect((await (await request.get('/api/system/nodes')).json()).length).toBeGreaterThanOrEqual(3);
    expect((await (await request.get('/api/system/db')).json()).length).toBeGreaterThanOrEqual(3);
  });
});

test.describe('Global search', () => {
  test('finds users, sessions and NAS by query', async ({ request }) => {
    const res = await request.get('/api/search?q=jdoe');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.users.some(u => u.username === 'jdoe')).toBe(true);
    expect(Array.isArray(body.sessions)).toBe(true);
    expect(Array.isArray(body.nas)).toBe(true);
  });

  test('empty query returns empty result groups', async ({ request }) => {
    const body = await (await request.get('/api/search?q=')).json();
    expect(body.users).toHaveLength(0);
    expect(body.sessions).toHaveLength(0);
    expect(body.nas).toHaveLength(0);
  });
});

test.describe('Dashboard', () => {
  test('summary returns KPI fields', async ({ request }) => {
    const body = await (await request.get('/api/dashboard/summary')).json();
    for (const k of ['activeSessions', 'acceptsToday', 'rejectsToday', 'challengesToday', 'acceptRate', 'health', 'uptimeSec', 'service']) {
      expect(k in body, `missing key ${k}`).toBe(true);
    }
    expect(['healthy', 'degraded']).toContain(body.health);
  });

  test('reject reasons, nas health, traffic and series endpoints work', async ({ request }) => {
    const reasons = await (await request.get('/api/dashboard/reject-reasons')).json();
    expect(Array.isArray(reasons)).toBe(true);
    expect(reasons.length).toBeGreaterThanOrEqual(1);

    const nas = await (await request.get('/api/dashboard/nas-health')).json();
    expect(nas.length).toBeGreaterThanOrEqual(1);
    for (const n of nas) expect(typeof n.latency_ms).toBe('number');

    const traffic = await (await request.get('/api/dashboard/traffic?days=7')).json();
    expect(traffic).toHaveLength(7);

    const series = await (await request.get('/api/dashboard/series')).json();
    expect(Array.isArray(series)).toBe(true);
  });
});

test.describe('NAS / Client management', () => {
  test('full lifecycle: create, detail, connectivity test, update, delete', async ({ request }) => {
    const name = uniq('e2e-switch');
    const created = await (await request.post('/api/nas', { data: { name, ip: '10.99.0.7', secret: 'e2esecret', type: 'switch', vendor: 'Cisco', protocols: ['PAP', 'EAP-PEAP'], default_vlan: 100 } })).json();
    expect(created.id).toBeGreaterThan(0);

    const detail = await (await request.get(`/api/nas/${created.id}`)).json();
    expect(detail.name).toBe(name);
    expect(detail.ip).toBe('10.99.0.7');
    expect(Array.isArray(detail.sessions)).toBe(true);
    expect(detail.protocols).toContain('EAP-PEAP');

    const testRes = await (await request.post(`/api/nas/${created.id}/test`, {})).json();
    expect(testRes.ping.reachable).toBe(true);
    expect(testRes.ping.latencyMs).toBeGreaterThan(0);
    expect(['Access-Accept', 'Access-Reject']).toContain(testRes.auth.type);

    const upd = await (await request.put(`/api/nas/${created.id}`, { data: { default_vlan: 200, enabled: false } })).json();
    expect(upd.ok).toBe(true);
    const after = await (await request.get(`/api/nas/${created.id}`)).json();
    expect(after.default_vlan).toBe(200);
    expect(after.enabled).toBe(0);

    const del = await (await request.delete(`/api/nas/${created.id}`)).json();
    expect(del.ok).toBe(true);
  });

  test('validation: missing fields rejected', async ({ request }) => {
    const res = await request.post('/api/nas', { data: { ip: '10.0.0.9' } });
    expect(res.status()).toBe(400);
  });

  test('topology returns nas, nodes and links', async ({ request }) => {
    const body = await (await request.get('/api/nas/topology')).json();
    expect(body.nas.length).toBeGreaterThanOrEqual(1);
    expect(body.nodes.length).toBeGreaterThanOrEqual(1);
    expect(body.links.length).toBeGreaterThanOrEqual(1);
  });

  test('404 for missing nas', async ({ request }) => {
    const res = await request.get('/api/nas/999999');
    expect(res.status()).toBe(404);
  });
});

test.describe('Identity & Access', () => {
  test('user create -> profile with timeline -> update -> delete', async ({ request }) => {
    const username = uniq('e2euser');
    const created = await (await request.post('/api/users', { data: { username, password: 'pw', full_name: 'E2E User', email: 'e2e@test.io', group_name: 'Guests', status: 'active' } })).json();
    expect(created.id).toBeGreaterThan(0);

    const profile = await (await request.get(`/api/users/${created.id}`)).json();
    expect(profile.username).toBe(username);
    expect(profile.group_name).toBe('Guests');
    expect(Array.isArray(profile.timeline)).toBe(true);
    expect(Array.isArray(profile.auths)).toBe(true);
    expect(Array.isArray(profile.sessions)).toBe(true);
    expect(Array.isArray(profile.certs)).toBe(true);

    const upd = await (await request.put(`/api/users/${created.id}`, { data: { group_name: 'Engineering', mfa_enabled: true } })).json();
    expect(upd.ok).toBe(true);
    const after = await (await request.get(`/api/users/${created.id}`)).json();
    expect(after.group_name).toBe('Engineering');
    expect(after.mfa_enabled).toBe(1);

    const del = await (await request.delete(`/api/users/${created.id}`)).json();
    expect(del.ok).toBe(true);
  });

  test('bulk import adds multiple users', async ({ request }) => {
    const before = (await (await request.get('/api/users')).json()).length;
    const res = await (await request.post('/api/users/import', { data: { rows: [
      { username: uniq('bulka'), password: 'p1', email: 'a@x.io', status: 'active' },
      { username: uniq('bulkb'), password: 'p2', group_name: 'Guests' },
    ] } })).json();
    expect(res.added).toBe(2);
    expect(res.total).toBe(2);
    const after = (await (await request.get('/api/users')).json()).length;
    expect(after).toBe(before + 2);
  });

  test('CSV and JSON export', async ({ request }) => {
    const csv = await request.get('/api/users/export?format=csv');
    expect(csv.headers()['content-type']).toContain('text/csv');
    expect(await csv.text()).toContain('username,full_name');

    const jsonRes = await request.get('/api/users/export?format=json');
    expect(jsonRes.headers()['content-type']).toContain('application/json');
    const arr = await jsonRes.json();
    expect(Array.isArray(arr)).toBe(true);
    expect(arr.length).toBeGreaterThanOrEqual(15);
  });

  test('groups: list, create with attributes, update, delete', async ({ request }) => {
    const name = uniq('Grp');
    const created = await (await request.post('/api/groups', { data: { name, description: 'e2e', radius_attributes: [['Tunnel-Private-Group-Id', '42']] } })).json();
    expect(created.id).toBeGreaterThan(0);

    const list = await (await request.get('/api/groups')).json();
    const g = list.find(x => x.id === created.id);
    expect(g).toBeTruthy();
    expect(g.radius_attributes[0][1]).toBe('42');

    await (await request.put(`/api/groups/${created.id}`, { data: { radius_attributes: [['Filter-Id', 'e2e-acl']] } })).json();
    const after = (await (await request.get('/api/groups')).json()).find(x => x.id === created.id);
    expect(after.radius_attributes[0][0]).toBe('Filter-Id');

    await (await request.delete(`/api/groups/${created.id}`)).json();
  });
});

test.describe('Policies & Routing', () => {
  test('policy CRUD', async ({ request }) => {
    const name = uniq('e2e-policy');
    const created = await (await request.post('/api/policies', { data: { name, mode: 'basic', rules: [{ id: 'r1', when: { field: 'user_group', op: 'equals', value: 'Guests' }, then: { action: 'assign_vlan', value: 20 } }] } })).json();
    expect(created.id).toBeGreaterThan(0);

    const upd = await (await request.put(`/api/policies/${created.id}`, { data: { enabled: false, code: 'policy x {}' } })).json();
    expect(upd.ok).toBe(true);
    const got = await (await request.get(`/api/policies/${created.id}`)).json();
    expect(got.enabled).toBe(0);
    expect(got.rules).toHaveLength(1);

    const del = await (await request.delete(`/api/policies/${created.id}`)).json();
    expect(del.ok).toBe(true);
  });

  test('dry-run evaluates matched and unmatched rules', async ({ request }) => {
    const res = await (await request.post('/api/policies/1/dry-run', { data: { username: 'guest_wifi', group: 'Guests', nas_ip: '10.0.20.5' } })).json();
    expect(res.policy).toBeTruthy();
    expect(res.traces.length).toBeGreaterThanOrEqual(1);
    expect(res.traces.some(t => t.status === 'matched')).toBe(true);
    expect(Array.isArray(res.attributes)).toBe(true);
  });

  test('dry-run on guest NAS subnet applies VLAN 20', async ({ request }) => {
    const res = await (await request.post('/api/policies/1/dry-run', { data: { username: 'x', group: 'Guests', nas_ip: '10.0.20.9' } })).json();
    expect(res.verdict).toBe('continue');
    const vlan = res.attributes.find(a => a[0] === 'Tunnel-Private-Group-Id');
    expect(vlan).toBeTruthy();
    expect(vlan[1]).toBe('20');
  });

  test('unlang validation flags invalid code and accepts valid code', async ({ request }) => {
    const bad = await (await request.post('/api/policies/validate', { data: { code: 'policy bad {\n    if (User-Name\n        update reply {\n        }\n}' } })).json();
    expect(bad.valid).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(1);

    const good = await (await request.post('/api/policies/validate', { data: { code: 'policy ok {\n    if (User-Name =~ /^j/) {\n        update reply {\n            Tunnel-Type = 13\n        }\n    }\n}' } })).json();
    expect(good.valid).toBe(true);
  });
});

test.describe('Certificates (PKI)', () => {
  test('CA summary + list', async ({ request }) => {
    const ca = await (await request.get('/api/certificates/ca')).json();
    expect(ca.ca).toBeTruthy();
    expect(ca.ca.cert_type).toBe('ca');
    expect(typeof ca.server).toBe('number');
    expect(typeof ca.clients).toBe('number');

    const list = await (await request.get('/api/certificates')).json();
    expect(list.length).toBeGreaterThanOrEqual(8);
    const servers = await (await request.get('/api/certificates?type=server')).json();
    expect(servers.every(c => c.cert_type === 'server')).toBe(true);
  });

  test('generate server cert + auto-renew toggle', async ({ request }) => {
    const cn = uniq('e2e-radius');
    const created = await (await request.post('/api/certificates', { data: { cert_type: 'server', cn, auto_renew: false } })).json();
    expect(created.id).toBeGreaterThan(0);
    await (await request.put(`/api/certificates/${created.id}`, { data: { auto_renew: true } })).json();
    const after = (await (await request.get('/api/certificates')).json()).find(c => c.id === created.id);
    expect(after.auto_renew).toBe(1);
  });

  test('generate client cert for EAP-TLS returns bundle payload', async ({ request }) => {
    const cn = uniq('e2e-cert-user');
    const res = await (await request.post('/api/certificates/generate-client', { data: { cn, owner: 'e2e', format: 'p12', password: 'secret' } })).json();
    expect(res.id).toBeGreaterThan(0);
    expect(res.filename).toBe(`${cn}.p12`);
    expect(res.format).toBe('p12');
    expect(res.password).toBe('secret');
  });

  test('revoke adds cert to CRL', async ({ request }) => {
    const cn = uniq('e2e-revoke');
    const created = await (await request.post('/api/certificates', { data: { cert_type: 'client', cn } })).json();
    const revoke = await (await request.post(`/api/certificates/${created.id}/revoke`, {})).json();
    expect(revoke.ok).toBe(true);
    expect(revoke.serial).toBeTruthy();
    const after = (await (await request.get('/api/certificates')).json()).find(c => c.id === created.id);
    expect(after.status).toBe('revoked');
  });
});

test.describe('Troubleshooter', () => {
  test('auth simulator: accept for valid credentials', async ({ request }) => {
    const res = await (await request.post('/api/troubleshooter/simulate', { data: { username: 'jdoe', password: 'corp123', nasIp: '10.0.0.1', eapMethod: 'EAP-PEAP' } })).json();
    expect(res.type).toBe('Access-Accept');
    expect(res.accepted).toBe(true);
    expect(res.steps.length).toBeGreaterThanOrEqual(5);
    expect(res.responseTimeMs).toBeGreaterThanOrEqual(0);
    const vlan = res.attributes.find(a => a[0] === 'Tunnel-Private-Group-Id');
    expect(vlan && vlan[1]).toBe('100');
  });

  test('auth simulator: wrong password -> reject Invalid Password', async ({ request }) => {
    const res = await (await request.post('/api/troubleshooter/simulate', { data: { username: 'jdoe', password: 'WRONG', nasIp: '10.0.0.1' } })).json();
    expect(res.type).toBe('Access-Reject');
    expect(res.rejectReason).toBe('Invalid Password');
    expect(res.steps.some(s => s.status === 'error')).toBe(true);
  });

  test('auth simulator: unknown user -> Unknown User', async ({ request }) => {
    const res = await (await request.post('/api/troubleshooter/simulate', { data: { username: 'nobody_here', password: 'x', nasIp: '10.0.0.1' } })).json();
    expect(res.type).toBe('Access-Reject');
    expect(res.rejectReason).toBe('Unknown User');
  });

  test('auth simulator: disabled user -> User Disabled', async ({ request }) => {
    const res = await (await request.post('/api/troubleshooter/simulate', { data: { username: 'old-hires', password: 'corp123', nasIp: '10.0.0.1' } })).json();
    expect(res.type).toBe('Access-Reject');
    expect(res.rejectReason).toBe('User Disabled');
  });

  test('auth simulator: MFA user -> Access-Challenge', async ({ request }) => {
    const res = await (await request.post('/api/troubleshooter/simulate', { data: { username: 'mchen', password: 'corp123', nasIp: '10.0.0.1', eapMethod: 'EAP-PEAP' } })).json();
    expect(res.type).toBe('Access-Challenge');
    expect(res.replyMessage).toContain('Token');
  });

  test('auth simulator: EAP-TLS with expired cert -> Certificate Expired', async ({ request }) => {
    const res = await (await request.post('/api/troubleshooter/simulate', { data: { username: 'expired-cert', password: 'corp123', nasIp: '10.0.0.1', eapMethod: 'EAP-TLS' } })).json();
    expect(res.type).toBe('Access-Reject');
    expect(res.rejectReason).toBe('Certificate Expired');
  });

  test('auth simulator: group policy denial', async ({ request }) => {
    const res = await (await request.post('/api/troubleshooter/simulate', { data: { username: 'noperm', password: 'corp123', nasIp: '10.0.0.1' } })).json();
    expect(res.type).toBe('Access-Reject');
    expect(res.rejectReason).toBe('Group Policy Denied');
  });

  test('logs: list, filter and CSV export', async ({ request }) => {
    const logs = await (await request.get('/api/troubleshooter/logs?limit=50')).json();
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0].packet_type).toBeTruthy();

    const accepts = await (await request.get('/api/troubleshooter/logs?filter=Access-Accept&limit=10')).json();
    expect(accepts.every(l => l.packet_type === 'Access-Accept')).toBe(true);

    const csv = await request.get('/api/troubleshooter/logs?format=csv&limit=5');
    expect(csv.headers()['content-type']).toContain('text/csv');
    expect(await csv.text()).toContain('packet_type');

    const reasons = await (await request.get('/api/troubleshooter/reasons')).json();
    expect(reasons.length).toBeGreaterThanOrEqual(1);
  });

  test('live-logs snapshot returns recent entries', async ({ request }) => {
    const body = await (await request.get('/api/service/live-logs')).json();
    expect(Array.isArray(body)).toBe(true);
  });

  test('CoA disconnect drops an active session', async ({ request }) => {
    const sessions = await (await request.get('/api/troubleshooter/sessions?status=active')).json();
    if (sessions.length === 0) return test.skip();
    const target = sessions[0];
    const res = await (await request.post(`/api/troubleshooter/sessions/${target.acct_session_id}/disconnect`, {})).json();
    expect(res.ok).toBe(true);
    expect(res.coaType).toBe('Disconnect-Request');
    expect(res.message).toContain('Disconnect-Request sent');
  });
});

test.describe('Service', () => {
  test('status reports running; restart cycles and comes back', async ({ request }) => {
    const before = await (await request.get('/api/service/status')).json();
    expect(before.status).toBe('running');

    const res = await (await request.post('/api/service/restart', {})).json();
    expect(res.status).toBe('running');
    expect(res.pid).toBeGreaterThan(0);

    const after = await (await request.get('/api/service/status')).json();
    expect(after.status).toBe('running');
  });

  test('config-check reports valid in mock mode', async ({ request }) => {
    const check = await (await request.get('/api/service/config-check')).json();
    expect(check.valid).toBe(true);
    expect(check.mode).toBe('mock');
    expect(Array.isArray(check.errors)).toBe(true);
  });

  test('metrics endpoint exposes Prometheus text counters', async ({ request }) => {
    const res = await request.get('/metrics');
    expect(res.headers()['content-type']).toContain('text/plain');
    const body = await res.text();
    expect(body).toContain('# TYPE freeradius_requests_total counter');
    expect(body).toMatch(/^freeradius_accepts_total \d+$/m);
    expect(body).toMatch(/^freeradius_active_sessions \d+$/m);
    expect(body).toMatch(/^freeradius_up [01]$/m);
    expect(body).toMatch(/^freeradius_uptime_seconds \d+$/m);
    expect(body).toMatch(/^freeradius_cluster_node_load\{node="[^"]+"\} \d+(?:\.\d+)?$/m);
    expect(body).toMatch(/^freeradius_cluster_node_memory\{node="[^"]+"\} \d+(?:\.\d+)?$/m);

    const viaApi = await request.get('/api/metrics');
    expect(await viaApi.text()).toContain('freeradius_rejects_total');
  });
});

test.describe('Accounting', () => {
  test('stats and analytics endpoints', async ({ request }) => {
    const stats = await (await request.get('/api/accounting/stats')).json();
    for (const k of ['totalSessions', 'activeSessions', 'totalBytes', 'todayBytes']) expect(k in stats).toBe(true);

    const daily = await (await request.get('/api/accounting/daily?days=7')).json();
    expect(daily).toHaveLength(7);
    for (const d of daily) expect(typeof d.bytes).toBe('number');

    const hourly = await (await request.get('/api/accounting/hourly?hours=24')).json();
    expect(hourly).toHaveLength(24);

    const topUsers = await (await request.get('/api/accounting/top-users')).json();
    expect(topUsers.length).toBeGreaterThanOrEqual(1);

    const topNas = await (await request.get('/api/accounting/top-nas')).json();
    expect(topNas.length).toBeGreaterThanOrEqual(1);
  });

  test('session history with filters', async ({ request }) => {
    const all = await (await request.get('/api/accounting/sessions')).json();
    expect(all.length).toBeGreaterThanOrEqual(1);
    expect(all[0].acct_session_id).toBeTruthy();

    const active = await (await request.get('/api/accounting/sessions?status=active')).json();
    expect(active.every(s => s.status === 'active')).toBe(true);

    const q = await (await request.get('/api/accounting/sessions?q=jdoe')).json();
    expect(q.every(s => (s.username || '').includes('jdoe'))).toBe(true);
  });
});

test.describe('System settings', () => {
  test('cluster nodes CRUD', async ({ request }) => {
    const created = await (await request.post('/api/system/nodes', { data: { name: uniq('node'), host: 'node-e2e.acme.net', role: 'standby' } })).json();
    expect(created.id).toBeGreaterThan(0);
    await (await request.put(`/api/system/nodes/${created.id}`, { data: { status: 'degraded' } })).json();
    const nodes = await (await request.get('/api/system/nodes')).json();
    expect(nodes.find(n => n.id === created.id).status).toBe('degraded');
    await (await request.delete(`/api/system/nodes/${created.id}`)).json();
  });

  test('db connections CRUD', async ({ request }) => {
    const created = await (await request.post('/api/system/db', { data: { name: uniq('db'), host: 'pg-e2e.acme.net', db_type: 'postgresql', port: 5432 } })).json();
    expect(created.id).toBeGreaterThan(0);
    await (await request.put(`/api/system/db/${created.id}`, { data: { status: 'degraded' } })).json();
    await (await request.delete(`/api/system/db/${created.id}`)).json();
  });

  test('api keys: generate returns key once, revoke removes', async ({ request }) => {
    const created = await (await request.post('/api/system/keys', { data: { name: uniq('e2e-key'), role: 'write' } })).json();
    expect(created.key.startsWith('fr_')).toBe(true);
    expect(created.key.length).toBeGreaterThan(20);
    const keys = await (await request.get('/api/system/keys')).json();
    expect(keys.some(k => k.id === created.id)).toBe(true);
    await (await request.delete(`/api/system/keys/${created.id}`)).json();
    const after = await (await request.get('/api/system/keys')).json();
    expect(after.some(k => k.id === created.id)).toBe(false);
  });

  test('rbac roles and audit activity', async ({ request }) => {
    const roles = await (await request.get('/api/system/roles')).json();
    expect(roles.length).toBeGreaterThanOrEqual(4);
    const admin = roles.find(r => r.name === 'Administrator');
    expect(admin.permissions).toContain('system');

    const activity = await (await request.get('/api/system/activity')).json();
    expect(activity.length).toBeGreaterThanOrEqual(5);
    for (const a of activity) expect(a.action).toBeTruthy();
  });
});
