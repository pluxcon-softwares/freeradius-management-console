import { Router } from 'express';
import { db, now } from '../schema.js';
import { engine } from '../engine.js';

export const usersRouter = Router();

usersRouter.get('/', (req, res) => {
  const { q = '', group, status, limit = 200 } = req.query;
  const params = [];
  let sql = `SELECT u.*, g.name AS group_name FROM users u LEFT JOIN groups g ON u.group_id = g.id WHERE 1=1`;
  if (q) { sql += ' AND (u.username LIKE ? OR u.full_name LIKE ? OR u.email LIKE ? OR u.mac_address LIKE ?)'; params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`); }
  if (group) { sql += ' AND g.name = ?'; params.push(group); }
  if (status) { sql += ' AND u.status = ?'; params.push(status); }
  sql += ' ORDER BY u.username LIMIT ?';
  params.push(Number(limit) || 200);
  res.json(db.prepare(sql).all(...params));
});

usersRouter.get('/export', (req, res) => {
  const rows = db.prepare('SELECT u.username, u.full_name, u.email, u.password, u.status, u.mfa_enabled, g.name AS group_name FROM users u LEFT JOIN groups g ON u.group_id = g.id').all();
  if (req.query.format === 'csv') {
    const header = 'username,full_name,email,password,status,mfa,group';
    const lines = rows.map(r => [r.username, r.full_name, r.email, r.password, r.status, r.mfa_enabled ? '1' : '0', r.group_name].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="users.csv"');
    return res.send([header, ...lines].join('\n'));
  }
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="users.json"');
  res.json(rows);
});

usersRouter.post('/import', (req, res) => {
  const { rows } = req.body;
  if (!Array.isArray(rows)) return res.status(400).json({ error: 'rows array required' });
  const result = engine.importUsers(rows);
  res.json(result);
});

usersRouter.get('/:id', (req, res) => {
  const u = db.prepare('SELECT u.*, g.name AS group_name FROM users u LEFT JOIN groups g ON u.group_id = g.id WHERE u.id = ?').get(req.params.id);
  if (!u) return res.status(404).json({ error: 'User not found' });
  const auths = db.prepare('SELECT ts, packet_type, nas_ip, mac, reject_reason, response_time_ms, eap_method FROM auth_logs WHERE username = ? ORDER BY ts DESC LIMIT 20').all(u.username);
  const sessions = db.prepare('SELECT * FROM sessions WHERE username = ? ORDER BY started_at DESC LIMIT 20').all(u.username);
  const certs = db.prepare("SELECT * FROM certificates WHERE cert_type = 'client' AND (owner = ? OR cn = ?)").all(u.username, u.username);
  const timeline = [];
  for (const c of certs) timeline.push({ ts: c.issued_at, type: 'cert_issued', detail: `Client certificate ${c.cn} issued` });
  for (const a of auths.slice(0, 10)) timeline.push({ ts: a.ts, type: a.packet_type, detail: `${a.packet_type} from ${a.nas_ip}${a.reject_reason ? ' - ' + a.reject_reason : ''}` });
  for (const s of sessions.slice(0, 10)) timeline.push({ ts: s.started_at, type: s.status === 'active' ? 'session_started' : 'session_ended', detail: `Session ${s.acct_session_id} on VLAN ${s.vlan}` });
  timeline.sort((a, b) => new Date(b.ts) - new Date(a.ts));
  res.json({ ...u, auths, sessions, certs, timeline });
});

usersRouter.post('/', (req, res) => {
  const { username, password, full_name, email, status, group_name, role, mfa_enabled, mac_address } = req.body;
  if (!username) return res.status(400).json({ error: 'username required' });
  const group = group_name ? db.prepare('SELECT id FROM groups WHERE name = ?').get(group_name) : null;
  const result = db.prepare(
    'INSERT INTO users (username, password, full_name, email, phone, mac_address, status, group_id, role, mfa_enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(username, password || 'radius', full_name || '', email || '', '', mac_address || '', status || 'active', group ? group.id : null, role || 'user', mfa_enabled ? 1 : 0, now());
  res.status(201).json({ id: result.lastInsertRowid });
});

usersRouter.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'User not found' });
  const b = req.body;
  const group = b.group_name ? db.prepare('SELECT id FROM groups WHERE name = ?').get(b.group_name) : null;
  db.prepare(
    'UPDATE users SET username=?, password=?, full_name=?, email=?, phone=?, mac_address=?, status=?, group_id=?, role=?, mfa_enabled=?, notes=? WHERE id=?'
  ).run(
    b.username ?? existing.username, b.password ?? existing.password, b.full_name ?? existing.full_name,
    b.email ?? existing.email, b.phone ?? existing.phone, b.mac_address ?? existing.mac_address,
    b.status ?? existing.status, group ? group.id : existing.group_id, b.role ?? existing.role,
    b.mfa_enabled === undefined ? existing.mfa_enabled : b.mfa_enabled ? 1 : 0,
    b.notes ?? existing.notes, req.params.id
  );
  res.json({ ok: true });
});

usersRouter.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export const groupsRouter = Router();

groupsRouter.get('/', (req, res) => {
  const rows = db.prepare('SELECT g.*, COUNT(u.id) AS member_count FROM groups g LEFT JOIN users u ON u.group_id = g.id GROUP BY g.id').all();
  res.json(rows.map(r => ({ ...r, radius_attributes: (() => { try { return JSON.parse(r.radius_attributes); } catch { return []; } })() })));
});

groupsRouter.post('/', (req, res) => {
  const { name, description, radius_attributes } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const result = db.prepare('INSERT INTO groups (name, description, radius_attributes, created_at) VALUES (?, ?, ?, ?)')
    .run(name, description || '', JSON.stringify(radius_attributes || []), now());
  res.status(201).json({ id: result.lastInsertRowid });
});

groupsRouter.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM groups WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Group not found' });
  const b = req.body;
  db.prepare('UPDATE groups SET name=?, description=?, radius_attributes=? WHERE id=?')
    .run(b.name ?? existing.name, b.description ?? existing.description, JSON.stringify(b.radius_attributes ?? (() => { try { return JSON.parse(existing.radius_attributes); } catch { return []; } })()), req.params.id);
  res.json({ ok: true });
});

groupsRouter.delete('/:id', (req, res) => {
  db.prepare('UPDATE users SET group_id = NULL WHERE group_id = ?').run(req.params.id);
  db.prepare('DELETE FROM groups WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});
