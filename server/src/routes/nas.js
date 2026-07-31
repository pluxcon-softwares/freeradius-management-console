import { Router } from 'express';
import { db, now } from '../schema.js';
import { engine } from '../engine.js';

export const nasRouter = Router();

const parseJson = (v, fallback) => {
  try { return JSON.parse(v); } catch { return fallback; }
};

nasRouter.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM nas ORDER BY id').all();
  res.json(rows.map(r => ({ ...r, protocols: parseJson(r.protocols, []) })));
});

nasRouter.get('/topology', (req, res) => {
  const nas = db.prepare("SELECT id, name, ip, type, vendor, status, latency_ms FROM nas WHERE enabled = 1").all();
  const nodes = db.prepare("SELECT id, name, host, role, status FROM cluster_nodes").all();
  const links = [];
  for (const n of nas) {
    const primary = nodes.find(nd => nd.role === 'active');
    if (primary) links.push({ source: n.id, sourceType: 'nas', target: primary.id, targetType: 'node', primary: true });
    const standby = nodes.find(nd => nd.role === 'standby');
    if (standby && Math.random() > 0.5) links.push({ source: n.id, sourceType: 'nas', target: standby.id, targetType: 'node', primary: false });
  }
  res.json({ nas, nodes, links });
});

nasRouter.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM nas WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'NAS not found' });
  const sessions = db.prepare("SELECT acct_session_id, username, ip_address, started_at, bytes_in, bytes_out FROM sessions WHERE nas_id = ? AND status = 'active'").all(req.params.id);
  res.json({ ...row, protocols: parseJson(row.protocols, []), sessions });
});

nasRouter.post('/', (req, res) => {
  const { name, ip, secret, type, vendor, location, description, protocols, default_vlan, enabled } = req.body;
  if (!name || !ip || !secret) return res.status(400).json({ error: 'name, ip and secret are required' });
  const result = db.prepare(
    'INSERT INTO nas (name, ip, secret, type, vendor, location, description, protocols, default_vlan, enabled, status, latency_ms, packet_loss, last_seen, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(name, ip, secret, type || 'switch', vendor || '', location || '', description || '', JSON.stringify(protocols || ['PAP', 'CHAP', 'EAP-PEAP']), default_vlan || null, enabled === undefined ? 1 : enabled ? 1 : 0, 'online', 2 + Math.random() * 4, 0, now(), now());
  engine._log('info', 'radclient', `NAS ${name} (${ip}) added to clients.conf`);
  res.status(201).json({ id: result.lastInsertRowid });
});

nasRouter.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM nas WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'NAS not found' });
  const b = { ...existing, ...req.body };
  db.prepare(
    'UPDATE nas SET name=?, ip=?, secret=?, type=?, vendor=?, location=?, description=?, protocols=?, default_vlan=?, enabled=? WHERE id=?'
  ).run(b.name, b.ip, b.secret, b.type, b.vendor || '', b.location || '', b.description || '', JSON.stringify(b.protocols || parseJson(existing.protocols, [])), b.default_vlan ?? null, b.enabled ? 1 : 0, req.params.id);
  res.json({ ok: true });
});

nasRouter.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM nas WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

nasRouter.post('/:id/test', async (req, res) => {
  const nas = db.prepare('SELECT * FROM nas WHERE id = ?').get(req.params.id);
  if (!nas) return res.status(404).json({ error: 'NAS not found' });
  const ping = await engine.pingTest(nas.ip);
  const auth = await engine.simulateAuth({ username: 'switch-mgmt', password: 'radius', nasIp: nas.ip, eapMethod: 'PAP' });
  const updatedLatency = ping.latencyMs;
  db.prepare('UPDATE nas SET latency_ms = ?, packet_loss = ?, status = ?, last_seen = ? WHERE id = ?')
    .run(updatedLatency, ping.packetLoss, ping.packetLoss > 8 ? 'degraded' : 'online', now(), nas.id);
  res.json({ ping, auth: { type: auth.type, responseTimeMs: auth.responseTimeMs } });
});

export const topologyRouter = nasRouter;
