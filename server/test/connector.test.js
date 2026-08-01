import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSystemctlStatus, parseRadiusdC, parseRadclient, parseRadiusLogLine, parsePing } from '../src/radius/parsers.js';
import { FreeRadiusConnector } from '../src/radius/connector.js';
import { createFakeVm } from '../src/radius/fake.js';
import { createLocalExec } from '../src/radius/local.js';

function makeConnector(vm, overrides = {}) {
  const cfg = {
    mode: 'real', execType: 'fake', host: '192.168.56.101', sshPort: 22, sshUser: 'root',
    sudo: '', service: 'radiusd', radiusLog: '/var/log/freeradius/radius.log',
    secret: 'testing123', authPort: 1812, ...overrides,
  };
  const conn = new FreeRadiusConnector(cfg);
  conn._fakeVm = vm;
  conn._exec = vm.exec;
  return conn;
}

test('parseSystemctlStatus: running', () => {
  const out = 'Active: active (running) since Thu 2026-08-01 09:12:45 UTC; 1h 23min ago\n   Main PID: 48211 (radiusd)';
  const st = parseSystemctlStatus(out);
  assert.equal(st.status, 'running');
  assert.equal(st.pid, 48211);
  assert.ok(st.since.includes('2026-08-01'));
});

test('parseSystemctlStatus: stopped and failed', () => {
  assert.equal(parseSystemctlStatus('Active: inactive (dead)').status, 'stopped');
  assert.equal(parseSystemctlStatus('Active: failed (Result: exit-code) since').status, 'failed');
});

test('parseRadclient: real radclient -x output format (Received Access-Reject Id ...)', () => {
  const out = [
    'Sent Access-Request Id 62 from 0.0.0.0:34719 to 127.0.0.1:1812 length 66',
    '\tUser-Name = "testuser"',
    '\tUser-Password = "testpass"',
    'Received Access-Reject Id 62 from 127.0.0.1:1812 to 127.0.0.1:34719 length 38',
    '\tMessage-Authenticator = 0x6adb83fef89b90977253159113be7822',
  ].join('\n');
  const r = parseRadclient(out);
  assert.equal(r.type, 'Access-Reject');
  assert.ok(r.attributes.some(a => a[0] === 'Message-Authenticator'));
});

test('parseRadiusdC: Debian Info/Skipping lines are not errors', () => {
  const out = [
    'Sat Aug  1 01:29:21 2026 : Warning: Ignoring "sql" (see raddb/mods-available/README.rst)',
    'Sat Aug  1 01:29:21 2026 : Info:  # Skipping contents of \'if\' as it is always \'false\' -- /etc/freeradius/3.0/sites-enabled/inner-tunnel:366',
    'Sat Aug  1 01:29:21 2026 : Info: Loaded virtual server default',
  ].join('\n');
  const r = parseRadiusdC(out);
  assert.equal(r.valid, true);
  assert.equal(r.errors.length, 0);
  assert.ok(r.warnings.length >= 1);
});

test('configCheck: nonzero exit marks config invalid', async () => {
  const vm = createFakeVm();
  const conn = makeConnector(vm);
  vm.failConfigCheck = true;
  const r = await conn.configCheck();
  assert.equal(r.valid, false);
  assert.equal(r.mode, 'real');
});

test('parseRadiusdC: valid config with warnings', () => {
  const out = 'Reading config file /etc/freeradius/3.0/radiusd.conf\nConfiguration is OK';
  const r = parseRadiusdC(out);
  assert.equal(r.valid, true);
  assert.equal(r.errors.length, 0);
});

test('parseRadiusdC: invalid config reports file:line errors', () => {
  const out = [
    'Reading config file /etc/freeradius/3.0/radiusd.conf',
    '/etc/freeradius/3.0/sites-enabled/default:22: Failed to parse "update" directive',
    '/etc/freeradius/3.0/policy.d/accounting:45: Unknown attribute "Tunnel-Typo"',
    'Errors reading or parsing configuration file.',
  ].join('\n');
  const r = parseRadiusdC(out);
  assert.equal(r.valid, false);
  assert.equal(r.errors.length, 2);
  assert.equal(r.errors[0].line, 22);
  assert.match(r.errors[1].message, /Unknown attribute/);
});

test('parseRadclient: Access-Accept with attributes', () => {
  const out = [
    'Sent Access-Request Id 3',
    'Received response ID 3, code = Access-Accept, length = 74',
    '\tReply-Message = "Welcome"',
    '\tTunnel-Private-Group-Id:0 = "100"',
  ].join('\n');
  const r = parseRadclient(out);
  assert.equal(r.type, 'Access-Accept');
  assert.equal(r.replyMessage, 'Welcome');
  assert.ok(r.attributes.some(a => a[0] === 'Tunnel-Private-Group-Id' && a[1] === '100'));
});

test('parseRadclient: timeout => no-response', () => {
  const r = parseRadclient('Sending Access-Request of socket 3... Timeout waiting for response.');
  assert.equal(r.noResponse, true);
});

test('parseRadiusLogLine: accept/reject/challenge detection', () => {
  const accept = parseRadiusLogLine('(0) Sat Aug  1 10:41:02 2026 : Auth: Login OK: [jdoe] (from client nas-1 port 1 cli 00:11:22:33:44:55)');
  assert.equal(accept.packet_type, 'Access-Accept');
  assert.equal(accept.username, 'jdoe');
  const reject = parseRadiusLogLine('(0) Sat Aug  1 10:41:05 2026 : Auth: Login incorrect: [jdoe]');
  assert.equal(reject.packet_type, 'Access-Reject');
});

test('parsePing extracts latency and loss', () => {
  const out = '2 packets transmitted, 2 received, 0% packet loss, time 1002ms\nrtt min/avg/max/mdev = 1.280/1.350/1.420/0.070 ms';
  const r = parsePing(out, 0);
  assert.equal(r.reachable, true);
  assert.equal(r.latencyMs, 1.35);
  assert.equal(r.packetLoss, 0);
});

test('connector: mock mode delegates to engine', async () => {
  const conn = new FreeRadiusConnector({ ...({}), mode: 'mock' });
  conn._fakeVm = null;
  const st = await conn.serviceStatus();
  assert.equal(st.status, 'running');
  assert.equal(conn.mode, 'mock');
});

test('local transport runs commands on the same host', async () => {
  const local = createLocalExec({});
  const res = await local(`node -e "process.stdout.write('local-ok')"`);
  assert.equal(res.code, 0);
  assert.equal(res.stdout.trim(), 'local-ok');
});

test('local transport supports stdin for radclient-style packets', async () => {
  const local = createLocalExec({});
  const res = await local(`node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>process.stdout.write(d.trim()))"`, { stdin: 'User-Name = "jdoe"' });
  assert.equal(res.code, 0);
  assert.equal(res.stdout, 'User-Name = "jdoe"');
});

test('connector: real serviceStatus parses systemd output', async () => {
  const vm = createFakeVm();
  const conn = makeConnector(vm);
  const st = await conn.serviceStatus();
  assert.equal(st.status, 'running');
  assert.equal(st.pid, 48211);
  assert.ok(vm.calls.some(c => c.command.includes('systemctl status radiusd')));
});

test('connector: real restart runs config-check then systemctl restart', async () => {
  const vm = createFakeVm();
  const conn = makeConnector(vm);
  const states = [];
  conn.broadcast = (m) => states.push(m);
  const res = await conn.restartService();
  assert.equal(res.status, 'running');
  const cmds = vm.calls.map(c => c.command);
  assert.ok(cmds.some(c => c.includes('radiusd -C')), 'config check ran first');
  const checkIdx = cmds.findIndex(c => c.includes('radiusd -C'));
  const restartIdx = cmds.findIndex(c => c.includes('systemctl restart'));
  const statusIdx = cmds.findIndex(c => c.includes('systemctl status'));
  assert.ok(checkIdx > -1 && restartIdx > -1 && statusIdx > -1);
  assert.ok(checkIdx < restartIdx && restartIdx < statusIdx);
  assert.ok(states.some(s => s.state.status === 'restarting'));
});

test('connector: real restart refuses when config is invalid', async () => {
  const vm = createFakeVm();
  vm.configInvalid = true;
  const conn = makeConnector(vm);
  await assert.rejects(
    () => conn.restartService(),
    (err) => { assert.equal(err.status, 400); assert.match(err.message, /Config error/); return true; }
  );
  assert.ok(vm.calls.some(c => c.command.includes('radiusd -C')));
  assert.ok(!vm.calls.some(c => c.command.includes('systemctl restart')));
});

test('connector: real simulateAuth sends radclient packet and parses response', async () => {
  const vm = createFakeVm();
  const conn = makeConnector(vm);
  const res = await conn.simulateAuth({ username: 'jdoe', password: 'corp123', nasIp: '192.168.56.101' });
  assert.equal(res.type, 'Access-Accept');
  assert.equal(res.accepted, true);
  assert.equal(res.mode, 'real');
  assert.equal(res.decisions, 2);
  assert.ok(res.attributes.some(a => a[0] === 'Tunnel-Private-Group-Id'));
  const call = vm.calls.find(c => c.command.includes('radclient'));
  assert.ok(call, 'radclient invoked');
  assert.ok(call.stdin.includes('User-Name = "jdoe"'));
  assert.ok(call.stdin.includes('User-Password = "corp123"'));
});

test('connector: real fetchLogs parses radius.log lines', async () => {
  const vm = createFakeVm();
  const conn = makeConnector(vm);
  const logs = await conn.fetchLogs(50);
  assert.ok(logs.length >= 3);
  assert.ok(logs.some(l => l.packet_type === 'Access-Accept'));
  assert.ok(logs.some(l => l.packet_type === 'Access-Reject'));
});

test('connector: real pingNas parses ping output', async () => {
  const vm = createFakeVm();
  const conn = makeConnector(vm);
  const r = await conn.pingNas('10.0.0.1');
  assert.equal(r.reachable, true);
  assert.equal(typeof r.latencyMs, 'number');
});
