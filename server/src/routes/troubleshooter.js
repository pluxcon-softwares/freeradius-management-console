import { Router } from 'express';
import { db } from '../schema.js';
import { engine } from '../engine.js';
import { connector } from '../radius/connector.js';

export const troubleshooterRouter = Router();

troubleshooterRouter.get('/logs', (req, res) => {
  const { limit = 200, filter = '', q = '', format = '' } = req.query;
  const params = [];
  let sql = 'SELECT * FROM auth_logs WHERE 1=1';
  if (filter) { sql += ' AND packet_type = ?'; params.push(filter); }
  if (q) { sql += ' AND (username LIKE ? OR nas_ip LIKE ? OR mac LIKE ?)'; params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  sql += ' ORDER BY ts DESC LIMIT ?';
  params.push(Number(limit) || 200);
  const rows = db.prepare(sql).all(...params).map(r => {
    try { r.attributes = JSON.parse(r.attributes); } catch { r.attributes = []; }
    return r;
  });
  if (format === 'csv') {
    const header = 'ts,packet_type,username,nas_ip,mac,reply_message,reject_reason,response_time_ms,eap_method';
    const lines = rows.map(r => [r.ts, r.packet_type, r.username, r.nas_ip, r.mac, r.reply_message, r.reject_reason, r.response_time_ms, r.eap_method].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="radius-logs.csv"');
    return res.send([header, ...lines].join('\n'));
  }
  res.json(rows);
});

troubleshooterRouter.get('/reasons', (req, res) => {
  const rows = db.prepare("SELECT reject_reason, COUNT(*) c FROM auth_logs WHERE reject_reason IS NOT NULL GROUP BY reject_reason ORDER BY c DESC").all();
  res.json(rows);
});

troubleshooterRouter.post('/simulate', async (req, res) => {
  const result = await connector.simulateAuth(req.body || {});
  res.json(result);
});

troubleshooterRouter.get('/sessions', (req, res) => {
  const { status = 'active' } = req.query;
  const rows = db.prepare('SELECT * FROM sessions WHERE status = ? ORDER BY started_at DESC LIMIT 100').all(status);
  res.json(rows);
});

troubleshooterRouter.post('/sessions/:acct/disconnect', (req, res) => {
  const result = engine.disconnectSession(req.params.acct);
  res.json(result);
});

export const serviceRouter = Router();

serviceRouter.get('/status', async (req, res) => {
  try {
    const st = await connector.serviceStatus();
    res.json({ ...st, mode: connector.mode });
  } catch (e) {
    res.status(502).json({ error: `FreeRADIUS host unreachable: ${e.message}` });
  }
});

serviceRouter.post('/restart', async (req, res) => {
  try {
    const result = await connector.restartService();
    res.json({ ...result, mode: connector.mode });
  } catch (e) {
    const status = e.status || 502;
    res.status(status).json({ error: e.message, configCheck: e.configCheck });
  }
});

serviceRouter.get('/config-check', async (req, res) => {
  try {
    res.json(await connector.configCheck());
  } catch (e) {
    res.status(502).json({ error: `FreeRADIUS host unreachable: ${e.message}` });
  }
});

serviceRouter.get('/live-logs', async (req, res) => {
  try {
    res.json(await connector.fetchLogs(200));
  } catch (e) {
    res.status(502).json({ error: `FreeRADIUS host unreachable: ${e.message}` });
  }
});
