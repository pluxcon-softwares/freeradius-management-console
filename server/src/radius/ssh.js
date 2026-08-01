import { spawn } from 'node:child_process';

export function createSshExec(cfg) {
  const ssh = () => process.env.FR_SSH_BIN || 'ssh';

  return function sshExec(command, { stdin } = {}) {
    const args = [
      '-p', String(cfg.sshPort || 22),
      '-o', 'StrictHostKeyChecking=accept-new',
      '-o', 'ConnectTimeout=10',
      '-o', 'BatchMode=yes',
    ];
    if (cfg.sshKey) args.push('-i', cfg.sshKey);
    args.push(`${cfg.sshUser}@${cfg.host}`, command);

    return new Promise((resolve, reject) => {
      const child = spawn(ssh(), args, { stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`SSH command timed out: ${command.slice(0, 80)}`));
      }, 30000);

      child.stdout.on('data', (d) => { stdout += d.toString(); });
      child.stderr.on('data', (d) => { stderr += d.toString(); });
      child.on('error', (err) => { if (!settled) { settled = true; clearTimeout(timer); reject(err); } });
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ code: code ?? -1, stdout, stderr });
      });
      if (stdin) child.stdin.write(stdin);
      child.stdin.end();
    });
  };
}
