import { Router } from 'express';
import { db, now } from '../schema.js';

export const systemRouter = Router();

const parseJson = (v, fallback) => { try { return JSON.parse(v); } catch { return fallback; } };

systemRouter.get('/nodes', (req, res) => {
  res.json(db.prepare('SELECT * FROM cluster_nodes ORDER BY id').all());
});

systemRouter.post('/nodes', (req, res) => {
  const { name, host, role, status } = req.body;
  if (!name || !host) return res.status(400).json({ error: 'name and host required' });
  const result = db.prepare('INSERT INTO cluster_nodes (name, host, role, status, load_pct, memory_pct, radius_instances, last_heartbeat) VALUES (?, ?, ?, ?, 0, 0, 2, ?)')
    .run(name, host, role || 'active', status || 'online', now());
  res.status(201).json({ id: result.lastInsertRowid });
});

systemRouter.put('/nodes/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM cluster_nodes WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Node not found' });
  const b = req.body;
  db.prepare('UPDATE cluster_nodes SET name=?, host=?, role=?, status=? WHERE id=?')
    .run(b.name ?? existing.name, b.host ?? existing.host, b.role ?? existing.role, b.status ?? existing.status, req.params.id);
  res.json({ ok: true });
});

systemRouter.delete('/nodes/:id', (req, res) => {
  db.prepare('DELETE FROM cluster_nodes WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

systemRouter.get('/db', (req, res) => {
  res.json(db.prepare('SELECT * FROM db_connections ORDER BY id').all());
});

systemRouter.post('/db', (req, res) => {
  const { name, db_type, host, port, database, username } = req.body;
  if (!name || !host) return res.status(400).json({ error: 'name and host required' });
  const result = db.prepare('INSERT INTO db_connections (name, db_type, host, port, database, username, status, latency_ms, connected_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(name, db_type || 'postgresql', host, port || 5432, database || 'radius', username || 'radius_user', 'connected', 1 + Math.random() * 3, now());
  res.status(201).json({ id: result.lastInsertRowid });
});

systemRouter.put('/db/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM db_connections WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'DB connection not found' });
  const b = req.body;
  db.prepare('UPDATE db_connections SET name=?, db_type=?, host=?, port=?, database=?, username=?, status=? WHERE id=?')
    .run(b.name ?? existing.name, b.db_type ?? existing.db_type, b.host ?? existing.host, b.port ?? existing.port, b.database ?? existing.database, b.username ?? existing.username, b.status ?? existing.status, req.params.id);
  res.json({ ok: true });
});

systemRouter.delete('/db/:id', (req, res) => {
  db.prepare('DELETE FROM db_connections WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

systemRouter.get('/keys', (req, res) => {
  res.json(db.prepare('SELECT * FROM api_keys ORDER BY id').all());
});

systemRouter.post('/keys', (req, res) => {
  const { name, role } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const key = 'fr_' + Array.from({ length: 20 }, () => 'abcdef0123456789'[Math.floor(Math.random() * 16)]).join('');
  const result = db.prepare('INSERT INTO api_keys (name, key, role, created_at) VALUES (?, ?, ?, ?)').run(name, key, role || 'readonly', now());
  res.status(201).json({ id: result.lastInsertRowid, key });
});

systemRouter.delete('/keys/:id', (req, res) => {
  db.prepare('DELETE FROM api_keys WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

systemRouter.get('/roles', (req, res) => {
  const counts = db.prepare('SELECT role, COUNT(*) c FROM users GROUP BY role').all();
  const roleMap = { user: 0, operator: 0, admin: 0, device: 0 };
  for (const r of counts) roleMap[r.role] = r.c;
  res.json([
    { id: 'admin', name: 'Administrator', description: 'Full console access including system settings', members: roleMap.admin || 1, permissions: ['read', 'write', 'config', 'system'] },
    { id: 'operator', name: 'Operator', description: 'Manage users, policies, and troubleshoot sessions', members: roleMap.operator || 2, permissions: ['read', 'write'] },
    { id: 'noc', name: 'NOC Analyst', description: 'View-only access to logs, accounting, and dashboards', members: 6, permissions: ['read'] },
    { id: 'auditor', name: 'Auditor', description: 'Read-only access to logs and certificate lifecycle', members: 2, permissions: ['read'] },
  ]);
});

systemRouter.get('/activity', (req, res) => {
  const events = [
    { ts: now(), actor: 'mchen', action: 'policy.update', target: 'Guest VLAN Assignment', detail: 'Updated rule r2' },
    { ts: new Date(Date.now() - 12 * 60000).toISOString(), actor: 'rbrown', action: 'nas.test', target: 'Branch Office', detail: 'Ping 24.6ms, Access-Accept in 3.2ms' },
    { ts: new Date(Date.now() - 48 * 60000).toISOString(), actor: 'system', action: 'service.restart', target: 'radius1', detail: 'Clean reload in 1.1s' },
    { ts: new Date(Date.now() - 130 * 60000).toISOString(), actor: 'jsmith', action: 'session.disconnect', target: 'acct-xyz', detail: 'CoA Disconnect-Request sent' },
    { ts: new Date(Date.now() - 200 * 60000).toISOString(), actor: 'mchen', action: 'cert.generate', target: 'lwang', detail: 'Client cert issued, valid 365d' },
    { ts: new Date(Date.now() - 320 * 60000).toISOString(), actor: 'rbrown', action: 'user.import', target: 'CSV upload', detail: 'Added 24 users' },
    { ts: new Date(Date.now() - 440 * 60000).toISOString(), actor: 'srodriguez', action: 'nas.create', target: 'Branch Office', detail: 'Added switch via wizard' },
    { ts: new Date(Date.now() - 560 * 60000).toISOString(), actor: 'system', action: 'api.key_created', target: 'CI Pipeline', detail: 'Write key generated' },
    { ts: new Date(Date.now() - 700 * 60000).toISOString(), actor: 'mchen', action: 'policy.validate', target: 'ACL Enforcement', detail: 'Dry run: 1 trace, verdict continue' },
    { ts: new Date(Date.now() - 900 * 60000).toISOString(), actor: 'system', action: 'cert.renew', target: 'radius.acme.net', detail: 'Auto-renewal succeeded via ACME' },
  ];
  res.json(events);
});
