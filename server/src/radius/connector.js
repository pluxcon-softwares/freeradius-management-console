import { engine } from '../engine.js';
import { connectorConfig } from '../config.js';
import { createSshExec } from './ssh.js';
import { createLocalExec } from './local.js';
import { createFakeVm } from './fake.js';
import { parseSystemctlStatus, parseRadiusdC, parseRadclient, parseRadiusLogLine, parsePing } from './parsers.js';

export class FreeRadiusConnector {
  constructor(cfg = connectorConfig) {
    this.cfg = cfg;
    this.broadcast = () => {};
    this._seenLogs = new Set();
    this._logTimer = null;
  }

  get real() { return this.cfg.mode === 'real'; }
  get mode() { return this.real ? 'real' : 'mock'; }

  exec() {
    if (!this._exec) {
      if (this.cfg.execType === 'fake') {
        this._exec = (this._fakeVm = createFakeVm()).exec;
      } else if (this.cfg.execType === 'local') {
        this._exec = createLocalExec(this.cfg);
      } else {
        this._exec = createSshExec(this.cfg);
      }
    }
    return this._exec;
  }

  get fakeVm() { this.exec(); return this._fakeVm; }

  async serviceStatus() {
    if (!this.real) return engine.serviceState;
    const { stdout } = await this.exec()(`${this.cfg.sudo}systemctl status ${this.cfg.service} --no-pager`);
    return parseSystemctlStatus(stdout);
  }

  async configCheck() {
    if (!this.real) {
      return { mode: 'mock', valid: true, checkedAt: new Date().toISOString(), errors: [], warnings: [] };
    }
    const bin = this.cfg.bin || this.cfg.service;
    const { stdout, stderr, code } = await this.exec()(`${this.cfg.sudo}${bin} -C`);
    const parsed = parseRadiusdC(stdout);
    const errors = code === 0
      ? parsed.errors
      : [...parsed.errors, { file: 'config', message: (stderr.trim() || 'config check failed').slice(0, 200) }];
    return {
      mode: 'real', code, checkedAt: new Date().toISOString(),
      valid: code === 0 && errors.length === 0, errors, warnings: parsed.warnings,
    };
  }

  async restartService() {
    if (!this.real) return engine.restartService();
    this.broadcast({ type: 'service', state: { status: 'restarting' } });
    const check = await this.configCheck();
    if (!check.valid) {
      const e = check.errors[0] || {};
      const err = new Error(`Config error — ${e.file || 'unknown'}:${e.line ?? ''} ${e.message || 'radiusd -C failed'}`);
      err.configCheck = check;
      err.status = 400;
      throw err;
    }
    await this.exec()(`${this.cfg.sudo}systemctl restart ${this.cfg.service}`);
    const status = await this.serviceStatus();
    this.broadcast({ type: 'service', state: status });
    return status;
  }

  async fetchLogs(limit = 200) {
    if (!this.real) return engine.liveLogs.slice(-limit);
    const { stdout } = await this.exec()(`tail -n ${Number(limit) || 200} ${this.cfg.radiusLog}`);
    return stdout.split('\n').filter(Boolean).slice(-(Number(limit) || 200)).map(parseRadiusLogLine);
  }

  async simulateAuth(payload = {}) {
    if (!this.real) return engine.simulateAuth(payload);
    const { username = 'test', password = '', nasIp, mac = '00:00:00:00:00:00', eapMethod } = payload;
    const target = nasIp || '127.0.0.1';
    const lines = [
      `User-Name = "${username}"`,
      `User-Password = "${password}"`,
      `NAS-IP-Address = ${target}`,
      'NAS-Port-Type = Ethernet',
      `Calling-Station-Id = "${mac}"`,
    ];
    if (eapMethod) lines.push('EAP-Message = 0x00');
    const cmd = `${this.cfg.sudo}radclient -x ${target}:${this.cfg.authPort} auth ${this.cfg.secret}`;
    const start = Date.now();
    const { stdout, code } = await this.exec()(cmd, { stdin: lines.join('\n') + '\n' });
    const parsed = parseRadclient(stdout);
    const responseTimeMs = Date.now() - start;
    const type = parsed.noResponse ? 'no-response' : parsed.type || (code === 0 ? 'Access-Accept' : 'no-response');
    const status = type === 'Access-Accept' ? 'ok' : type === 'Access-Challenge' ? 'warn' : 'error';
    return {
      type,
      accepted: type === 'Access-Accept',
      responseTimeMs,
      username,
      nasIp: target,
      attributes: parsed.attributes,
      replyMessage: parsed.replyMessage,
      rejectReason: type === 'Access-Reject' ? (parsed.replyMessage || 'Rejected by server') : null,
      decisions: 2,
      steps: [
        { title: 'Access-Request sent', detail: `radclient → ${target}:${this.cfg.authPort} (${eapMethod || 'PAP'})`, status: 'info', attrs: [{ name: 'User-Name', value: username }, { name: 'NAS-IP-Address', value: target }] },
        { title: 'Response received', detail: `${type} in ${responseTimeMs} ms`, status, attrs: parsed.attributes.slice(0, 5) },
      ],
      mode: 'real',
    };
  }

  async pingNas(ip) {
    if (!this.real) return engine.pingTest(ip);
    const { stdout, code } = await this.exec()(`ping -c 2 ${ip}`);
    return parsePing(stdout, code);
  }

  startLiveLogPoll(broadcast = () => {}) {
    if (!this.real || this._logTimer) return;
    this.broadcast = broadcast;
    this._logTimer = setInterval(async () => {
      try {
        const entries = await this.fetchLogs(50);
        for (const e of entries) {
          const key = `${e.ts}|${e.message}`;
          if (!this._seenLogs.has(key)) {
            this._seenLogs.add(key);
            this.broadcast({ type: 'log', entry: e });
          }
        }
      } catch { /* VM unreachable — keep polling */ }
    }, 3000);
  }
}

export const connector = new FreeRadiusConnector();
