import express from 'express';
import cors from 'cors';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

import { db } from './schema.js';
import { seed } from './seed.js';
import { seedHistory } from './seed_history.js';
import { engine } from './engine.js';
import { connector } from './radius/connector.js';
import { nasRouter } from './routes/nas.js';
import { usersRouter, groupsRouter } from './routes/users.js';
import { policiesRouter } from './routes/policies.js';
import { certsRouter } from './routes/certs.js';
import { troubleshooterRouter, serviceRouter } from './routes/troubleshooter.js';
import { accountingRouter, dashboardRouter } from './routes/accounting.js';
import { systemRouter } from './routes/system.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 4000;

seed();
seedHistory();

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

app.get('/api/search', (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ users: [], sessions: [], nas: [] });
  const like = `%${q}%`;
  const users = db.prepare('SELECT id, username, full_name, mac_address, status FROM users WHERE username LIKE ? OR full_name LIKE ? OR mac_address LIKE ? LIMIT 8').all(like, like, like);
  const sessions = db.prepare("SELECT acct_session_id, username, ip_address, nas_ip, status FROM sessions WHERE username LIKE ? OR mac LIKE ? OR ip_address LIKE ? OR acct_session_id LIKE ? LIMIT 8").all(like, like, like, like);
  const nas = db.prepare('SELECT id, name, ip, type FROM nas WHERE name LIKE ? OR ip LIKE ? LIMIT 8').all(like, like);
  res.json({ users, sessions, nas });
});

app.use('/api/nas', nasRouter);
app.use('/api/users', usersRouter);
app.use('/api/groups', groupsRouter);
app.use('/api/policies', policiesRouter);
app.use('/api/certificates', certsRouter);
app.use('/api/troubleshooter', troubleshooterRouter);
app.use('/api/service', serviceRouter);
app.use('/api/accounting', accountingRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/system', systemRouter);

app.get('/api/health', async (req, res) => {
  let service = 'running';
  let pid = engine.serviceState.pid;
  try {
    const st = await connector.serviceStatus();
    service = st.status;
    if (st.pid) pid = st.pid;
  } catch { /* host unreachable — report engine state */ }
  res.json({ ok: true, service, pid, mode: connector.mode, activeSessions: engine.activeSessions.size });
});

app.get(['/metrics', '/api/metrics'], (req, res) => {
  const nodes = db.prepare('SELECT name, load_pct, memory_pct FROM cluster_nodes').all();
  const lines = [
    '# HELP freeradius_requests_total RADIUS requests received (window)',
    '# TYPE freeradius_requests_total counter',
    `freeradius_requests_total ${engine.counter.requests}`,
    '# HELP freeradius_accepts_total RADIUS Access-Accept responses (window)',
    '# TYPE freeradius_accepts_total counter',
    `freeradius_accepts_total ${engine.counter.accepts}`,
    '# HELP freeradius_rejects_total RADIUS Access-Reject responses (window)',
    '# TYPE freeradius_rejects_total counter',
    `freeradius_rejects_total ${engine.counter.rejects}`,
    '# HELP freeradius_challenges_total RADIUS Access-Challenge responses (window)',
    '# TYPE freeradius_challenges_total counter',
    `freeradius_challenges_total ${engine.counter.challenges}`,
    '# HELP freeradius_active_sessions Current concurrent authenticated sessions',
    '# TYPE freeradius_active_sessions gauge',
    `freeradius_active_sessions ${engine.activeSessions.size}`,
    '# HELP freeradius_up Whether the radiusd service is running',
    '# TYPE freeradius_up gauge',
    `freeradius_up ${engine.serviceState.status === 'running' ? 1 : 0}`,
    '# HELP freeradius_uptime_seconds radiusd process uptime in seconds',
    '# TYPE freeradius_uptime_seconds gauge',
    `freeradius_uptime_seconds ${Math.floor((Date.now() - engine.serviceState.startedAt) / 1000)}`,
    '# HELP freeradius_cluster_node_load Cluster node load percentage',
    '# TYPE freeradius_cluster_node_load gauge',
    ...nodes.map(n => `freeradius_cluster_node_load{node="${n.name}"} ${n.load_pct}`),
    '# HELP freeradius_cluster_node_memory Cluster node memory percentage',
    '# TYPE freeradius_cluster_node_memory gauge',
    ...nodes.map(n => `freeradius_cluster_node_memory{node="${n.name}"} ${n.memory_pct}`),
  ];
  res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
  res.send(lines.join('\n'));
});

const CLIENT_DIST = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get(/^\/(?!api).*/, (req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

engine.broadcast = (msg) => {
  const payload = JSON.stringify(msg);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(payload);
  }
};

connector.startLiveLogPoll(engine.broadcast);

wss.on('connection', async (ws) => {
  let service = engine.serviceState.status;
  let pid = engine.serviceState.pid;
  try {
    const st = await connector.serviceStatus();
    service = st.status;
    if (st.pid) pid = st.pid;
  } catch { /* fall back to engine state */ }
  ws.send(JSON.stringify({ type: 'hello', service, pid, mode: connector.mode }));
  ws.send(JSON.stringify({ type: 'stats', stats: {
    accepts: engine.counter.accepts, rejects: engine.counter.rejects, challenges: engine.counter.challenges,
    requests: engine.counter.requests, activeSessions: engine.activeSessions.size, service,
  } }));
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'restart') {
        connector.restartService().catch(() => {});
      }
    } catch { /* ignore */ }
  });
});

engine.init();

server.listen(PORT, () => {
  console.log(`FreeRADIUS Console API listening on http://localhost:${PORT}`);
  console.log(`WebSocket live feed at ws://localhost:${PORT}/ws`);
});
