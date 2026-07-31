import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'server', 'data');

function killStaleServers() {
  try {
    if (process.platform === 'win32') {
      execSync('powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name=\'node.exe\'\" | Where-Object { $_.CommandLine -like \'*server/src/index.js*\' -and $_.CommandLine -notlike \'*global-setup*\' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"', { stdio: 'ignore' });
    }
  } catch { /* best effort */ }
}

export default async function globalSetup() {
  killStaleServers();
  await new Promise((r) => setTimeout(r, 500));
  for (let attempt = 0; attempt < 5; attempt++) {
    let stuck = false;
    for (const f of fs.readdirSync(dataDir)) {
      if (f.startsWith('e2e-test.db')) {
        try {
          fs.rmSync(path.join(dataDir, f), { force: true });
          console.log(`[e2e] removed test db file: ${f}`);
        } catch {
          stuck = true;
        }
      }
    }
    if (!stuck) return;
    console.log(`[e2e] db file locked, retry ${attempt + 1}...`);
    await new Promise(r => setTimeout(r, 500));
  }
}
