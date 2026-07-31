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

app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: engine.serviceState.status, activeSessions: engine.activeSessions.size });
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

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'hello', service: engine.serviceState.status, pid: engine.serviceState.pid }));
  ws.send(JSON.stringify({ type: 'stats', stats: {
    accepts: engine.counter.accepts, rejects: engine.counter.rejects, challenges: engine.counter.challenges,
    requests: engine.counter.requests, activeSessions: engine.activeSessions.size, service: engine.serviceState.status,
  } }));
  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'restart') {
        engine.restartService();
      }
    } catch { /* ignore */ }
  });
});

engine.init();

server.listen(PORT, () => {
  console.log(`FreeRADIUS Console API listening on http://localhost:${PORT}`);
  console.log(`WebSocket live feed at ws://localhost:${PORT}/ws`);
});
