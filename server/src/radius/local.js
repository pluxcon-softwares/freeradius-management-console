import { spawn } from 'node:child_process';

export function createLocalExec(cfg) {
  return function localExec(command, { stdin } = {}) {
    return new Promise((resolve, reject) => {
      const child = spawn(command, { shell: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGKILL');
        reject(new Error(`Local command timed out: ${command.slice(0, 80)}`));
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
