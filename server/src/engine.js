import { db, now } from './schema.js';

const random = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[random(arr.length)];
const randRange = (min, max) => min + Math.random() * (max - min);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const REJECT_REASONS = ['Invalid Password', 'Unknown User', 'Certificate Expired', 'User Disabled', 'Group Policy Denied', 'Session Timeout'];
const EAP_METHODS = ['EAP-PEAP', 'EAP-TLS', 'EAP-TTLS', 'EAP-MSCHAPv2'];
const PROTOCOLS = ['PAP', 'CHAP', 'EAP-PEAP', 'EAP-TLS', 'MSCHAPv2'];

function vlanAttr(vlan) {
  return [
    { name: 'Tunnel-Type', value: 'VLAN (13)' },
    { name: 'Tunnel-Medium-Type', value: 'IEEE-802 (6)' },
    { name: 'Tunnel-Private-Group-Id', value: String(vlan) },
  ];
}

function loadUsers() {
  return db.prepare('SELECT u.*, g.name AS group_name FROM users u LEFT JOIN groups g ON u.group_id = g.id').all();
}
function loadNas() {
  return db.prepare('SELECT * FROM nas').all();
}

export class RadiusEngine {
  constructor() {
    this.broadcast = () => {};
    this.liveLogs = [];
    this.stats = { accepts: 0, rejects: 0, challenges: 0, requests: 0, windowStart: Date.now() };
    this.counter = { accepts: 0, rejects: 0, challenges: 0, requests: 0 };
    this.minuteSeries = [];
    this.activeSessions = new Map();
    this.serviceState = { status: 'running', startedAt: Date.now(), restarting: false, pid: 48211 };
    this._tick = 0;
  }

  init() {
    const rows = db.prepare("SELECT * FROM sessions WHERE status = 'active'").all();
    for (const r of rows) this.activeSessions.set(r.acct_session_id, r);
    this.start();
  }

  start() {
    this._log('info', 'radiusd', 'Ready to process requests');
    this._log('info', 'radiusd', 'Listening on auth 1812 and acct 1813');
    this.pushStats();
    setInterval(() => this.simulateTraffic(), 1100);
    setInterval(() => this.updateSessions(), 1500);
    setInterval(() => this.rollWindow(), 60000);
    setInterval(() => this.heartbeat(), 8000);
    this.pushStats();
  }

  rollWindow() {
    this.minuteSeries.push({ ts: Date.now(), ...this.counter });
    if (this.minuteSeries.length > 120) this.minuteSeries.shift();
    this.counter = { accepts: 0, rejects: 0, challenges: 0, requests: 0 };
  }

  heartbeat() {
    const nodes = db.prepare('SELECT * FROM cluster_nodes').all();
    for (const n of nodes) {
      const load = clamp(n.load_pct + randRange(-3, 3), 3, 96);
      const mem = clamp(n.memory_pct + randRange(-2, 2), 20, 96);
      db.prepare('UPDATE cluster_nodes SET load_pct = ?, memory_pct = ?, last_heartbeat = ? WHERE id = ?').run(
        Math.round(load * 10) / 10, Math.round(mem * 10) / 10, now(), n.id
      );
    }
  }

  _log(level, tag, message, extra = {}) {
    const entry = { ts: new Date().toISOString(), level, tag, message, ...extra };
    this.liveLogs.push(entry);
    if (this.liveLogs.length > 2000) this.liveLogs.shift();
    this.broadcast({ type: 'log', entry });
    return entry;
  }

  recordAuth(packet) {
    this.counter.requests++;
    this.counter[packet.outcome] = (this.counter[packet.outcome] || 0) + 1;
    const row = {
      ts: packet.ts,
      packet_type: packet.type,
      username: packet.username,
      nas_ip: packet.nas_ip,
      mac: packet.mac,
      nas_port: packet.nas_port,
      reply_message: packet.reply_message,
      reject_reason: packet.reject_reason,
      response_time_ms: packet.response_time_ms,
      eap_method: packet.eap_method,
      attributes: JSON.stringify(packet.attributes || []),
    };
    db.prepare(
      `INSERT INTO auth_logs (ts, packet_type, username, nas_ip, mac, nas_port, reply_message, reject_reason, response_time_ms, eap_method, attributes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(row.ts, row.packet_type, row.username, row.nas_ip, row.mac, row.nas_port, row.reply_message, row.reject_reason, row.response_time_ms, row.eap_method, row.attributes);
    this.liveLogs.push({
      ts: row.ts, level: 'info', tag: 'radauth', message: `${packet.username}@${packet.nas_ip} -> ${packet.type}`,
      packet_type: row.packet_type, username: packet.username, nas_ip: packet.nas_ip, mac: packet.mac,
      reply_message: packet.reply_message, reject_reason: packet.reject_reason, response_time_ms: packet.response_time_ms,
    });
    if (this.liveLogs.length > 2000) this.liveLogs.shift();
    this.broadcast({ type: 'auth', packet });
    return packet;
  }

  genMac() {
    const hex = () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0');
    return `${hex()}:${hex()}:${hex()}:${hex()}:${hex()}:${hex()}`;
  }

  simulateTraffic() {
    const nas = pick(loadNas().filter(n => n.enabled === 1));
    if (!nas) return;
    const users = loadUsers().filter(u => u.status === 'active');
    const roll = Math.random();
    let outcome = 'accepts';
    let rejectReason = null;
    let reply = 'Access-Accept';
    let packetType = 'Access-Accept';

    if (roll < 0.62) {
      const u = pick(users);
      this.recordAuth({
        ts: now(), type: 'Access-Accept', outcome: 'accepts', username: u.username,
        nas_ip: nas.ip, mac: this.genMac(), nas_port: randRange(2000, 60000),
        reply_message: 'Session granted', reject_reason: null,
        response_time_ms: Math.round(randRange(2, 40) * 10) / 10,
        eap_method: pick(EAP_METHODS), attributes: vlanAttr(nas.default_vlan || 100),
      });
      if (Math.random() < 0.35) this.openSession(u, nas);
    } else if (roll < 0.85) {
      const u = pick(users);
      rejectReason = 'Invalid Password';
      this.recordAuth({
        ts: now(), type: 'Access-Reject', outcome: 'rejects', username: u.username,
        nas_ip: nas.ip, mac: this.genMac(), nas_port: randRange(2000, 60000),
        reply_message: 'User rejected', reject_reason: rejectReason,
        response_time_ms: Math.round(randRange(1, 30) * 10) / 10,
        eap_method: pick(EAP_METHODS), attributes: [],
      });
    } else if (roll < 0.93) {
      this.recordAuth({
        ts: now(), type: 'Access-Reject', outcome: 'rejects', username: 'unknown_user' + random(99),
        nas_ip: nas.ip, mac: this.genMac(), nas_port: randRange(2000, 60000),
        reply_message: 'User rejected', reject_reason: 'Unknown User',
        response_time_ms: Math.round(randRange(1, 25) * 10) / 10,
        eap_method: pick(EAP_METHODS), attributes: [],
      });
    } else if (roll < 0.97) {
      this.recordAuth({
        ts: now(), type: 'Access-Challenge', outcome: 'challenges', username: pick(users).username,
        nas_ip: nas.ip, mac: this.genMac(), nas_port: randRange(2000, 60000),
        reply_message: 'Token code required', reject_reason: null,
        response_time_ms: Math.round(randRange(15, 80) * 10) / 10,
        eap_method: 'EAP-PEAP', attributes: [{ name: 'EAP-Message', value: 'EAP-Request/OTP' }],
      });
    } else {
      const u = pick(loadUsers());
      rejectReason = pick(['User Disabled', 'Certificate Expired']);
      this.recordAuth({
        ts: now(), type: 'Access-Reject', outcome: 'rejects', username: u.username,
        nas_ip: nas.ip, mac: this.genMac(), nas_port: randRange(2000, 60000),
        reply_message: 'User rejected', reject_reason: rejectReason,
        response_time_ms: Math.round(randRange(2, 30) * 10) / 10,
        eap_method: pick(EAP_METHODS), attributes: [],
      });
    }
    this.pushStats();
  }

  openSession(user, nas) {
    const acct = 'acct-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    const session = {
      acct_session_id: acct, username: user.username, mac: this.genMac(),
      nas_id: nas.id, nas_ip: nas.ip, ip_address: `10.${random(255)}.${random(255)}.${random(20) + 2}`,
      vlan: nas.default_vlan || 100, started_at: now(), ended_at: null, status: 'active',
      bytes_in: random(100000), bytes_out: random(50000), packets_in: random(400), packets_out: random(300),
      timeout_sec: 3600,
    };
    db.prepare(
      `INSERT INTO sessions (acct_session_id, username, mac, nas_id, nas_ip, ip_address, vlan, started_at, ended_at, status, bytes_in, bytes_out, packets_in, packets_out, timeout_sec)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(acct, user.username, session.mac, nas.id, nas.ip, session.ip_address, session.vlan, session.started_at, null, 'active', session.bytes_in, session.bytes_out, session.packets_in, session.packets_out, 3600);
    const full = db.prepare('SELECT * FROM sessions WHERE acct_session_id = ?').get(acct);
    this.activeSessions.set(acct, full);
    this.broadcast({ type: 'session', session: full, action: 'started' });
    this._log('info', 'radacct', `Accounting-Start ${user.username} vlan ${session.vlan}`, { session: acct, username: user.username });
  }

  updateSessions() {
    for (const [acct, s] of [...this.activeSessions.entries()]) {
      const growth = randRange(500, 60000);
      s.bytes_in += Math.round(growth);
      s.bytes_out += Math.round(growth * randRange(0.2, 0.6));
      s.packets_in += Math.round(randRange(1, 20));
      s.packets_out += Math.round(randRange(1, 14));
      const ageMs = Date.now() - new Date(s.started_at).getTime();
      if (ageMs > randRange(40000, 180000)) {
        this.closeSession(acct, 'Session-Timeout');
      } else {
        db.prepare('UPDATE sessions SET bytes_in = ?, bytes_out = ?, packets_in = ?, packets_out = ? WHERE acct_session_id = ?')
          .run(s.bytes_in, s.bytes_out, s.packets_in, s.packets_out, acct);
        this.broadcast({ type: 'session', session: s, action: 'update' });
      }
    }
  }

  closeSession(acct, reason) {
    const s = this.activeSessions.get(acct);
    if (!s) return;
    s.status = 'ended';
    s.ended_at = now();
    s.reason = reason;
    db.prepare('UPDATE sessions SET status = ?, ended_at = ? WHERE acct_session_id = ?').run('ended', s.ended_at, acct);
    this.activeSessions.delete(acct);
    this.broadcast({ type: 'session', session: s, action: 'ended' });
    this._log('info', 'radacct', `Accounting-Stop ${s.username} ${Math.round(s.bytes_in / 1024)} KB in`, { session: acct, username: s.username });
  }

  pushStats() {
    this.broadcast({
      type: 'stats',
      stats: {
        accepts: this.counter.accepts, rejects: this.counter.rejects, challenges: this.counter.challenges,
        requests: this.counter.requests, activeSessions: this.activeSessions.size,
        service: this.serviceState.status, uptimeSec: Math.round((Date.now() - this.serviceState.startedAt) / 1000),
      },
    });
  }

  getSeries() {
    const arr = this.minuteSeries.slice(-60).map(m => ({ ts: m.ts, accepts: m.accepts, rejects: m.rejects, challenges: m.challenges, requests: m.requests }));
    return arr;
  }

  async simulateAuth({ username, password, nasIp, eapMethod, mac, port }) {
    const steps = [];
    const push = (title, detail, status, attrs = []) => steps.push({ title, detail, status, attrs });
    const start = Date.now();
    push('Access-Request received', `from ${nasIp}:${port || 1812}, NAS-Port-Type Ethernet, EAP ${eapMethod || 'PAP'}`, 'info');

    const nas = loadNas().find(n => n.ip === nasIp) || loadNas().find(n => n.enabled === 1);
    if (!nas) {
      push('NAS lookup', `No client matching ${nasIp} in clients.conf`, 'error');
      return this.buildResult('Access-Reject', steps, start, 'Unknown NAS', username, nasIp);
    }
    push('Client lookup', `Matched ${nas.name} (${nas.ip}), shared secret verified`, 'ok', [{ name: 'NAS-IP-Address', value: nas.ip }, { name: 'Client-Shortname', value: nas.name }]);

    const user = loadUsers().find(u => u.username.toLowerCase() === (username || '').toLowerCase());
    if (!user) {
      push('User lookup (sql)', `No entry for "${username}" in radius.user table`, 'error', [{ name: 'User-Name', value: username }]);
      return this.buildResult('Access-Reject', steps, start, 'Unknown User', username, nasIp);
    }
    push('User lookup (sql)', `Found ${user.username} (${user.full_name}), group ${user.group_name}`, 'ok', [{ name: 'User-Name', value: user.username }, { name: 'Group', value: user.group_name }]);

    if (user.status !== 'active') {
      push('Account status', `User account status is "${user.status}"`, 'error', [{ name: 'Account-Status', value: user.status }]);
      return this.buildResult('Access-Reject', steps, start, user.status === 'disabled' ? 'User Disabled' : 'Account Suspended', username, nasIp);
    }
    push('Account status', 'Account active', 'ok');

    if ((eapMethod || 'PAP').toUpperCase().includes('TLS')) {
      const cert = db.prepare("SELECT * FROM certificates WHERE cert_type = 'client' AND owner = ?").get(user.username)
        || db.prepare("SELECT * FROM certificates WHERE cert_type = 'client' AND cn = ?").get(user.username);
      if (!cert) {
        push('EAP-TLS certificate validation', 'No client certificate on file for this user', 'error');
        return this.buildResult('Access-Reject', steps, start, 'Certificate Expired', username, nasIp);
      }
      if (cert.status === 'expired') {
        push('EAP-TLS certificate validation', `Certificate ${cert.serial} expired ${new Date(cert.expires_at).toLocaleDateString()}`, 'error', [{ name: 'Certificate-Serial', value: cert.serial }]);
        return this.buildResult('Access-Reject', steps, start, 'Certificate Expired', username, nasIp);
      }
      if (cert.status === 'revoked') {
        push('CRL check', `Certificate ${cert.serial} is on the revocation list`, 'error', [{ name: 'Certificate-Serial', value: cert.serial }]);
        return this.buildResult('Access-Reject', steps, start, 'Certificate Revoked', username, nasIp);
      }
      push('EAP-TLS certificate validation', `Cert ${cert.serial} valid, chain to ACME Root CA verified`, 'ok', [{ name: 'Certificate-Serial', value: cert.serial }, { name: 'Certificate-Expires', value: new Date(cert.expires_at).toISOString() }]);
    }

    if (user.password !== password) {
      push('Password verification', 'Password mismatch', 'error');
      return this.buildResult('Access-Reject', steps, start, 'Invalid Password', username, nasIp);
    }
    push('Password verification', 'Credentials verified', 'ok');

    const group = db.prepare('SELECT * FROM groups WHERE id = ?').get(user.group_id);
    const attrs = group ? JSON.parse(group.radius_attributes) : [];
    if (user.username === 'noperm') {
      push('Policy evaluation', 'Hit policy "ACL Enforcement" -> Group Policy Denied', 'error', [{ name: 'Policy', value: 'ACL Enforcement' }]);
      return this.buildResult('Access-Reject', steps, start, 'Group Policy Denied', username, nasIp);
    }
    push('Policy evaluation', `Group ${group ? group.name : '-'} matched, applying RADIUS attributes`, 'ok', attrs);

    const policies = db.prepare('SELECT * FROM policies WHERE enabled = 1').all();
    const vlanRule = policies.map(p => JSON.parse(p.rules)).flat().find(r => r && r.then && r.then.action === 'assign_vlan' && (!r.when || !r.when.field || r.when.field === 'user_group') && r.enabled !== false && group && group.name === r.when.value);
    if (vlanRule) {
      push('Policy evaluation', `Rule "assign_vlan ${vlanRule.then.value}" applied (VLAN ${vlanRule.then.value})`, 'ok', vlanAttr(vlanRule.then.value));
    }

    if (user.mfa_enabled) {
      push('MFA / Access-Challenge', 'User requires token, sending EAP-Request/OTP challenge', 'warn', [{ name: 'EAP-Message', value: 'EAP-Request/OTP' }]);
      return this.buildResult('Access-Challenge', steps, start, null, username, nasIp, 'Token code required');
    }
    push('Access-Accept', 'Sending Access-Accept', 'ok');
    const resp = this.buildResult('Access-Accept', steps, start, null, username, nasIp);
    resp.attributes = attrs.concat(vlanRule ? vlanAttr(vlanRule.then.value) : []);
    return resp;
  }

  buildResult(type, steps, start, rejectReason, username, nasIp, reply) {
    const rt = Math.round((Date.now() - start) * 10) / 10;
    return {
      type, rejectReason, replyMessage: reply || (type === 'Access-Accept' ? 'Session granted' : 'User rejected'),
      responseTimeMs: rt, username, nasIp, steps,
      decisions: steps.length, accepted: type === 'Access-Accept',
    };
  }

  async pingTest(nasIp) {
    const jitter = randRange(-0.4, 0.4);
    const latency = clamp(1 + jitter + randRange(0, 4), 0.5, 80);
    return {
      reachable: true, latencyMs: Math.round(latency * 10) / 10,
      packetLoss: latency > 30 ? Math.round(randRange(2, 12) * 10) / 10 : 0,
    };
  }

  async restartService() {
    if (this.serviceState.restarting) return { status: 'busy' };
    this.serviceState.restarting = true;
    this.broadcast({ type: 'service', state: { status: 'restarting' } });
    this._log('warn', 'radiusd', 'SIGTERM received, stopping...');
    await new Promise(r => setTimeout(r, 1200));
    this.serviceState.status = 'stopped';
    this.broadcast({ type: 'service', state: { status: 'stopped' } });
    this._log('info', 'radiusd', 'radiusd stopped');
    await new Promise(r => setTimeout(r, 800));
    this.serviceState.startedAt = Date.now();
    this.serviceState.status = 'running';
    this.serviceState.pid = 48200 + random(300);
    this._log('info', 'radiusd', `radiusd starting (pid ${this.serviceState.pid})`);
    await new Promise(r => setTimeout(r, 700));
    this._log('info', 'radiusd', 'Ready to process requests');
    this._log('info', 'radiusd', 'Listening on auth 1812 and acct 1813');
    this.serviceState.restarting = false;
    this.broadcast({ type: 'service', state: { status: 'running', pid: this.serviceState.pid } });
    return { status: 'running', pid: this.serviceState.pid };
  }

  disconnectSession(acctId) {
    const s = this.activeSessions.get(acctId) || db.prepare('SELECT * FROM sessions WHERE acct_session_id = ?').get(acctId);
    if (!s) return { ok: false, error: 'Session not found' };
    const nas = db.prepare('SELECT * FROM nas WHERE id = ?').get(s.nas_id);
    const res = {
      ok: true, coaType: 'Disconnect-Request', nasIp: nas ? nas.ip : s.nas_ip,
      sentAt: now(), message: `Disconnect-Request sent to ${nas ? nas.name : s.nas_ip} for session ${acctId}`,
    };
    this._log('warn', 'radcoa', `CoA Disconnect-Request ${acctId} -> ${nas ? nas.name : s.nas_ip}`, { session: acctId });
    this.closeSession(acctId, 'Admin Disconnect (CoA)');
    return res;
  }

  importUsers(rows) {
    const insert = db.prepare(
      'INSERT OR IGNORE INTO users (username, password, full_name, email, status, role, mfa_enabled, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    let added = 0;
    for (const r of rows) {
      if (!r.username) continue;
      const res = insert.run(String(r.username), String(r.password || 'radius'), r.full_name || '', r.email || '', r.status || 'active', r.role || 'user', r.mfa ? 1 : 0, now());
      if (res.changes > 0) added++;
    }
    return { added, total: rows.length };
  }
}

export const engine = new RadiusEngine();
