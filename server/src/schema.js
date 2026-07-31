import { db } from './db.js';

export { db };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT,
  radius_attributes TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL DEFAULT 'radius',
  full_name TEXT,
  email TEXT,
  phone TEXT,
  mac_address TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  group_id INTEGER REFERENCES groups(id),
  role TEXT NOT NULL DEFAULT 'user',
  mfa_enabled INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TEXT NOT NULL,
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS nas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  ip TEXT NOT NULL,
  secret TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'switch',
  vendor TEXT,
  location TEXT,
  description TEXT,
  protocols TEXT NOT NULL DEFAULT '["PAP","CHAP","EAP-PEAP"]',
  default_vlan INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'online',
  latency_ms REAL NOT NULL DEFAULT 3.2,
  packet_loss REAL NOT NULL DEFAULT 0,
  last_seen TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  mode TEXT NOT NULL DEFAULT 'basic',
  enabled INTEGER NOT NULL DEFAULT 1,
  rules TEXT NOT NULL DEFAULT '[]',
  code TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS certificates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cert_type TEXT NOT NULL,
  cn TEXT NOT NULL,
  serial TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'valid',
  subject TEXT,
  issuer TEXT,
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  auto_renew INTEGER NOT NULL DEFAULT 0,
  key_usage TEXT,
  owner TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'readonly',
  created_at TEXT NOT NULL,
  last_used_at TEXT
);

CREATE TABLE IF NOT EXISTS cluster_nodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  host TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'radius',
  status TEXT NOT NULL DEFAULT 'online',
  load_pct REAL NOT NULL DEFAULT 12,
  memory_pct REAL NOT NULL DEFAULT 40,
  radius_instances INTEGER NOT NULL DEFAULT 2,
  last_heartbeat TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS db_connections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  db_type TEXT NOT NULL DEFAULT 'postgresql',
  host TEXT NOT NULL,
  port INTEGER NOT NULL DEFAULT 5432,
  database TEXT NOT NULL,
  username TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'connected',
  latency_ms REAL NOT NULL DEFAULT 1.2,
  connected_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  packet_type TEXT NOT NULL,
  username TEXT,
  nas_ip TEXT,
  mac TEXT,
  nas_port INTEGER,
  reply_message TEXT,
  reject_reason TEXT,
  response_time_ms REAL,
  eap_method TEXT,
  attributes TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  acct_session_id TEXT NOT NULL UNIQUE,
  username TEXT,
  mac TEXT,
  nas_id INTEGER,
  nas_ip TEXT,
  ip_address TEXT,
  vlan INTEGER,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  bytes_in INTEGER NOT NULL DEFAULT 0,
  bytes_out INTEGER NOT NULL DEFAULT 0,
  packets_in INTEGER NOT NULL DEFAULT 0,
  packets_out INTEGER NOT NULL DEFAULT 0,
  timeout_sec INTEGER NOT NULL DEFAULT 3600
);

CREATE INDEX IF NOT EXISTS idx_auth_logs_ts ON auth_logs(ts);
CREATE INDEX IF NOT EXISTS idx_auth_logs_user ON auth_logs(username);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(username);
CREATE INDEX IF NOT EXISTS idx_sessions_nas ON sessions(nas_id);
`;

db.exec(SCHEMA);

export function now() {
  return new Date().toISOString();
}

export function daysAgoISO(days, hours = 0, minutes = 0) {
  const d = new Date(Date.now() - days * 86400000 - hours * 3600000 - minutes * 60000);
  return d.toISOString();
}
