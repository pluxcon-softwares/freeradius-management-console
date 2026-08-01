import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.join(__dirname, '..', '.env');

function loadEnv() {
  try {
    const text = fs.readFileSync(ENV_PATH, 'utf8');
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (process.env[m[1]] === undefined) process.env[m[1]] = v;
    }
  } catch { /* no .env file — fine */ }
}

loadEnv();

export const connectorConfig = {
  mode: process.env.FR_MODE || 'mock',              // 'mock' | 'real'
  execType: process.env.FR_EXEC || 'ssh',           // 'ssh' | 'local' | 'fake'
  host: process.env.FR_SSH_HOST || '192.168.56.101',
  sshPort: Number(process.env.FR_SSH_PORT || 22),
  sshUser: process.env.FR_SSH_USER || 'root',
  sshKey: process.env.FR_SSH_KEY || '',
  sshPassword: process.env.FR_SSH_PASSWORD || '',
  sudo: (() => { const s = process.env.FR_SUDO_PREFIX || ''; return s && !s.endsWith(' ') ? `${s} ` : s; })(),
  service: process.env.FR_SERVICE_NAME || 'radiusd',
  bin: process.env.FR_BIN || process.env.FR_SERVICE_NAME || 'radiusd',
  radiusLog: process.env.FR_RADIUS_LOG || '/var/log/freeradius/radius.log',
  secret: process.env.FR_RADIUS_SECRET || '',
  authPort: Number(process.env.FR_RADIUS_AUTH_PORT || 1812),
};
