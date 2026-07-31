import { Router } from 'express';
import { db, now } from '../schema.js';

export const policiesRouter = Router();

policiesRouter.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM policies ORDER BY id').all();
  res.json(rows.map(r => {
    try { r.rules = JSON.parse(r.rules); } catch { r.rules = []; }
    return r;
  }));
});

policiesRouter.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM policies WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Policy not found' });
  try { row.rules = JSON.parse(row.rules); } catch { row.rules = []; }
  res.json(row);
});

policiesRouter.post('/', (req, res) => {
  const { name, description, mode, rules, code } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const result = db.prepare('INSERT INTO policies (name, description, mode, enabled, rules, code, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)')
    .run(name, description || '', mode || 'basic', JSON.stringify(rules || []), code || '', now());
  res.status(201).json({ id: result.lastInsertRowid });
});

policiesRouter.put('/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM policies WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Policy not found' });
  const b = req.body;
  db.prepare('UPDATE policies SET name=?, description=?, mode=?, enabled=?, rules=?, code=?, updated_at=? WHERE id=?')
    .run(b.name ?? existing.name, b.description ?? existing.description, b.mode ?? existing.mode,
      b.enabled === undefined ? existing.enabled : b.enabled ? 1 : 0,
      JSON.stringify(b.rules ?? (() => { try { return JSON.parse(existing.rules); } catch { return []; } })()),
      b.code ?? existing.code, now(), req.params.id);
  res.json({ ok: true });
});

policiesRouter.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM policies WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

policiesRouter.post('/validate', (req, res) => {
  const { code } = req.body;
  if (!code || !code.trim()) return res.json({ valid: true, errors: [], warnings: ['Empty policy'] });
  const errors = [];
  const warnings = [];
  const lines = code.split('\n');
  lines.forEach((ln, i) => {
    const line = ln.trim();
    if (line.includes('if (') && !line.includes(')')) errors.push({ line: i + 1, message: 'Missing closing ")" for if condition' });
    if (line.startsWith('policy ') && !line.endsWith('{') && !line.includes('{')) errors.push({ line: i + 1, message: 'policy block must open with "{"' });
    if (line.includes('update reply') && i + 1 < lines.length && lines[i + 1].trim() === '}') errors.push({ line: i + 1, message: 'update block is empty' });
  });
  if (!/^[a-z_]+$/.test(code.replace(/[{}()\n\r\t ]/g, '').replace(/"/g, '').split('=')[0] || 'x') && errors.length === 0 && code.length > 0) warnings.push({ line: 1, message: 'Policy name contains uppercase characters' });
  res.json({ valid: errors.length === 0, errors, warnings });
});

policiesRouter.post('/:id/dry-run', (req, res) => {
  const policy = db.prepare('SELECT * FROM policies WHERE id = ?').get(req.params.id);
  if (!policy) return res.status(404).json({ error: 'Policy not found' });
  const rules = (() => { try { return JSON.parse(policy.rules); } catch { return []; } })();
  const { username, group, nas_ip } = req.body;
  const traces = [];
  let verdict = 'continue';
  const groups = db.prepare('SELECT * FROM groups').all();
  const groupObj = groups.find(g => g.name === group);
  const groupAttrs = groupObj ? JSON.parse(groupObj.radius_attributes) : [];
  const applied = [];
  for (const rule of rules) {
    if (!rule || rule.enabled === false) { traces.push({ rule: rule && rule.id, status: 'skipped', detail: 'Rule disabled' }); continue; }
    const w = rule.when || {};
    const fieldValue = w.field === 'user_group' ? group : w.field === 'nas_ip' ? nas_ip : w.field === 'username' ? username : null;
    let matched = true;
    if (w.op === 'equals') matched = fieldValue === w.value;
    else if (w.op === 'in') {
      const cidr = w.value;
      if (fieldValue) {
        const ipA = fieldValue.split('.').map(Number);
        const [base, bits] = cidr.split('/');
        const ipB = base.split('.').map(Number);
        const shift = 32 - Number(bits);
        const a = (ipA[0] << 24 | ipA[1] << 16 | ipA[2] << 8 | ipA[3]) >>> 0;
        const b = (ipB[0] << 24 | ipB[1] << 16 | ipB[2] << 8 | ipB[3]) >>> 0;
        matched = (a >>> shift) === (b >>> shift);
      } else matched = false;
    }
    if (matched) {
      const t = rule.then || {};
      applied.push(t);
      traces.push({ rule: rule.id, status: 'matched', detail: `${w.field || 'any'} ${w.op} ${w.value} -> ${t.action} ${t.value}` });
      if (t.action === 'reject') verdict = 'reject';
      if (t.action === 'return') verdict = 'accept';
      if (t.action === 'assign_vlan' || t.action === 'set_filter') verdict = 'continue';
    } else {
      traces.push({ rule: rule.id, status: 'no-match', detail: `${w.field || 'any'} ${w.op} ${w.value} did not match` });
    }
  }
  res.json({
    policy: policy.name, verdict,
    applied: applied.map(a => ({ action: a.action, value: a.value })),
    traces,
    reply: verdict === 'reject' ? 'Access-Reject' : verdict === 'accept' ? 'Access-Accept' : 'Access-Accept (with attributes)',
    attributes: groupAttrs.concat(applied.map(a => a.action === 'assign_vlan' ? ['Tunnel-Private-Group-Id', String(a.value)] : a.action === 'set_filter' ? ['Filter-Id', a.value] : null).filter(Boolean)),
  });
});
