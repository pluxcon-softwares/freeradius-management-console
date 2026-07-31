import { Router } from 'express';
import { db } from '../schema.js';
import { engine } from '../engine.js';

export const accountingRouter = Router();

accountingRouter.get('/sessions', (req, res) => {
  const { status = '', q = '', from = '', to = '', limit = 200, offset = 0 } = req.query;
  const params = [];
  let sql = 'SELECT s.*, n.name AS nas_name FROM sessions s LEFT JOIN nas n ON s.nas_id = n.id WHERE 1=1';
  if (status) { sql += ' AND s.status = ?'; params.push(status); }
  if (q) { sql += ' AND (s.username LIKE ? OR s.mac LIKE ? OR s.acct_session_id LIKE ?)'; params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (from) { sql += ' AND s.started_at >= ?'; params.push(new Date(from).toISOString()); }
  if (to) { sql += ' AND s.started_at <= ?'; params.push(new Date(to).toISOString()); }
  sql += ' ORDER BY s.started_at DESC LIMIT ? OFFSET ?';
  params.push(Number(limit) || 200, Number(offset) || 0);
  res.json(db.prepare(sql).all(...params));
});

accountingRouter.get('/stats', (req, res) => {
  const totalSessions = db.prepare('SELECT COUNT(*) c FROM sessions').get().c;
  const activeSessions = engine.activeSessions.size;
  const totalBytes = db.prepare('SELECT COALESCE(SUM(bytes_in + bytes_out), 0) v FROM sessions').get().v;
  const today = new Date().toISOString().slice(0, 10);
  const todayBytes = db.prepare("SELECT COALESCE(SUM(bytes_in + bytes_out), 0) v FROM sessions WHERE started_at LIKE ?").get(today + '%').v;
  const avgDuration = db.prepare("SELECT ROUND(AVG((julianday(ended_at) - julianday(started_at)) * 86400)) v FROM sessions WHERE status = 'ended' AND ended_at IS NOT NULL").get().v;
  res.json({ totalSessions, activeSessions, totalBytes, todayBytes, avgDurationSec: avgDuration || 0 });
});

accountingRouter.get('/daily', (req, res) => {
  const days = Number(req.query.days) || 7;
  const rows = [];
  for (let d = days - 1; d >= 0; d--) {
    const start = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const q = db.prepare('SELECT COUNT(*) sessions, COALESCE(SUM(bytes_in + bytes_out), 0) bytes, COALESCE(SUM(bytes_in), 0) bin, COALESCE(SUM(bytes_out), 0) bout FROM sessions WHERE started_at LIKE ?').get(start + '%');
    rows.push({ day: start, sessions: q.sessions, bytes: q.bytes, bytesIn: q.bin, bytesOut: q.bout });
  }
  res.json(rows);
});

accountingRouter.get('/top-users', (req, res) => {
  res.json(db.prepare('SELECT username, COUNT(*) sessions, SUM(bytes_in + bytes_out) bytes FROM sessions WHERE username IS NOT NULL GROUP BY username ORDER BY bytes DESC LIMIT 10').all());
});

accountingRouter.get('/top-nas', (req, res) => {
  res.json(db.prepare('SELECT s.nas_ip, n.name nas_name, COUNT(*) sessions, SUM(bytes_in + bytes_out) bytes FROM sessions s LEFT JOIN nas n ON s.nas_id = n.id GROUP BY s.nas_ip ORDER BY bytes DESC LIMIT 10').all());
});

accountingRouter.get('/hourly', (req, res) => {
  const hours = Number(req.query.hours) || 24;
  const rows = [];
  for (let h = hours - 1; h >= 0; h--) {
    const d = new Date(Date.now() - h * 3600000);
    const label = d.toISOString().slice(0, 13);
    const q = db.prepare('SELECT COUNT(*) sessions, COALESCE(SUM(bytes_in + bytes_out), 0) bytes FROM sessions WHERE started_at LIKE ?').get(label + '%');
    rows.push({ hour: d.toISOString(), sessions: q.sessions, bytes: q.bytes });
  }
  res.json(rows);
});

export const dashboardRouter = Router();

dashboardRouter.get('/summary', (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const acceptsToday = db.prepare("SELECT COUNT(*) c FROM auth_logs WHERE packet_type = 'Access-Accept' AND ts LIKE ?").get(today + '%').c;
  const rejectsToday = db.prepare("SELECT COUNT(*) c FROM auth_logs WHERE packet_type = 'Access-Reject' AND ts LIKE ?").get(today + '%').c;
  const challengesToday = db.prepare("SELECT COUNT(*) c FROM auth_logs WHERE packet_type = 'Access-Challenge' AND ts LIKE ?").get(today + '%').c;
  const nodeStats = db.prepare('SELECT status, COUNT(*) c FROM cluster_nodes GROUP BY status').all();
  const health = nodeStats.some(n => n.status === 'degraded') ? 'degraded' : 'healthy';
  const acceptRate = acceptsToday + rejectsToday > 0 ? Math.round((acceptsToday / (acceptsToday + rejectsToday)) * 100) : 100;
  res.json({
    activeSessions: engine.activeSessions.size,
    acceptsToday, rejectsToday, challengesToday, acceptRate, health,
    uptimeSec: Math.round((Date.now() - engine.serviceState.startedAt) / 1000),
    service: engine.serviceState.status,
    nodes: nodeStats,
    authPerHour: Math.round(engine.liveLogs.length / Math.max(1, engine.minuteSeries.length || 1) * 10) / 10,
  });
});

dashboardRouter.get('/reject-reasons', (req, res) => {
  const days = Number(req.query.days) || 1;
  const since = new Date(Date.now() - days * 86400000).toISOString();
  res.json(db.prepare('SELECT reject_reason, COUNT(*) c FROM auth_logs WHERE reject_reason IS NOT NULL AND ts >= ? GROUP BY reject_reason ORDER BY c DESC').all(since));
});

dashboardRouter.get('/series', (req, res) => {
  res.json(engine.getSeries());
});

dashboardRouter.get('/nas-health', (req, res) => {
  res.json(db.prepare('SELECT id, name, ip, type, vendor, status, latency_ms, packet_loss, last_seen FROM nas ORDER BY id').all());
});

dashboardRouter.get('/traffic', (req, res) => {
  const days = Number(req.query.days) || 7;
  const rows = [];
  for (let d = days - 1; d >= 0; d--) {
    const day = new Date(Date.now() - d * 86400000).toISOString().slice(0, 10);
    const acc = db.prepare("SELECT COUNT(*) c FROM auth_logs WHERE packet_type = 'Access-Accept' AND ts LIKE ?").get(day + '%').c;
    const rej = db.prepare("SELECT COUNT(*) c FROM auth_logs WHERE packet_type = 'Access-Reject' AND ts LIKE ?").get(day + '%').c;
    const chal = db.prepare("SELECT COUNT(*) c FROM auth_logs WHERE packet_type = 'Access-Challenge' AND ts LIKE ?").get(day + '%').c;
    rows.push({ day, accepts: acc, rejects: rej, challenges: chal });
  }
  res.json(rows);
});
