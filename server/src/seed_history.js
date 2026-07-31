import { db, now } from './schema.js';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rnd = mulberry32(42);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

const usernames = ['jdoe', 'jsmith', 'mchen', 'rpatel', 'akumar', 'lwang', 'torres', 'rbrown', 'srodriguez', 'dhansen', 'esantos', 'wkeller', 'guest_wifi', 'cguest', 'printer-lobby', 'switch-mgmt', 'secure-vpn'];
const macs = ['02:00:56:1b:4a:11', 'a4:83:e7:2a:9b:44', 'f8:4d:89:3c:d1:66', '00:1b:44:dd:02:aa', 'b8:27:eb:54:22:90', 'cc:2d:21:77:19:02'];
const nasIps = ['10.0.0.1', '10.0.10.10', '10.0.10.11', '10.0.10.12', '10.0.20.5', '10.0.20.6', '10.0.0.253', '10.0.0.254'];
const eaps = ['EAP-PEAP', 'EAP-TLS', 'EAP-TTLS', 'MSCHAPv2'];
const REJECTS = ['Invalid Password', 'Unknown User', 'Certificate Expired', 'User Disabled', 'Group Policy Denied'];

export function seedHistory() {
  const cnt = db.prepare('SELECT COUNT(*) AS c FROM auth_logs').get().c;
  if (cnt > 100) return;

  const insertLog = db.prepare(
    'INSERT INTO auth_logs (ts, packet_type, username, nas_ip, mac, nas_port, reply_message, reject_reason, response_time_ms, eap_method, attributes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const insertSession = db.prepare(
    `INSERT INTO sessions (acct_session_id, username, mac, nas_id, nas_ip, ip_address, vlan, started_at, ended_at, status, bytes_in, bytes_out, packets_in, packets_out, timeout_sec)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const DAYS = 7;
  const nowMs = Date.now();
  const nasIds = db.prepare('SELECT id, ip, default_vlan FROM nas').all();

  let seq = 0;
  for (let d = DAYS; d >= 1; d--) {
    const dayStart = nowMs - d * 86400000;
    const base = 120 + Math.floor(rnd() * 260);
    for (let i = 0; i < base; i++) {
      const offset = i * (86400000 / base) + (rnd() - 0.5) * (86400000 / base);
      const ts = new Date(dayStart + offset);
      const user = pick(usernames);
      const nas = pick(nasIds);
      const mac = pick(macs);
      const roll = rnd();
      const eap = pick(eaps);
      const rt = Math.round((1 + rnd() * 38) * 10) / 10;
      let type, reason = null, reply = 'Session granted';
      if (roll < 0.74) {
        type = 'Access-Accept';
      } else if (roll < 0.88) {
        type = 'Access-Reject'; reason = 'Invalid Password'; reply = 'User rejected';
      } else if (roll < 0.95) {
        type = 'Access-Reject'; reason = 'Unknown User'; reply = 'User rejected';
      } else {
        type = 'Access-Challenge'; reply = 'Token code required';
      }
      insertLog.run(ts.toISOString(), type, user, nas.ip, mac, Math.floor(2000 + rnd() * 60000), reply, reason, rt, eap, JSON.stringify([]));

      if (type === 'Access-Accept' && rnd() < 0.3) {
        const durSec = Math.floor(300 + rnd() * 10800);
        const start = ts.getTime();
        const end = start + durSec * 1000;
        const bin = Math.floor(rnd() * 900000000);
        const bout = Math.floor(bin * rnd() * 0.8);
        const id = 'hist-' + (++seq).toString(36) + '-' + Math.floor(rnd() * 999999).toString(36);
        insertSession.run(
          id, user, mac, nas.id, nas.ip, `10.${Math.floor(rnd() * 255)}.${Math.floor(rnd() * 255)}.${2 + Math.floor(rnd() * 250)}`,
          nas.default_vlan, new Date(start).toISOString(), new Date(end).toISOString(), 'ended',
          bin, bout, Math.floor(bin / 60000), Math.floor(bout / 90000), 3600
        );
      }
    }
  }

  const active = db.prepare("SELECT COUNT(*) c FROM sessions WHERE status = 'active'").get().c;
  if (active === 0) {
    for (let i = 0; i < 14; i++) {
      const start = nowMs - Math.floor(rnd() * 7200000);
      const user = pick(usernames);
      const nas = pick(nasIds);
      const mac = pick(macs);
      const bin = Math.floor(1e6 + rnd() * 8e7);
      const bout = Math.floor(bin * rnd() * 0.7);
      insertSession.run(
        'act-' + i + '-' + Math.floor(rnd() * 1e6).toString(36), user, mac, nas.id, nas.ip,
        `10.${Math.floor(rnd() * 255)}.${Math.floor(rnd() * 255)}.${2 + Math.floor(rnd() * 250)}`,
        nas.default_vlan, new Date(start).toISOString(), null, 'active',
        bin, bout, Math.floor(bin / 60000), Math.floor(bout / 90000), 3600
      );
    }
  }
  console.log(`[seed] history seeded: ${db.prepare('SELECT COUNT(*) c FROM auth_logs').get().c} logs, ${db.prepare('SELECT COUNT(*) c FROM sessions').get().c} sessions`);
}
