import { db, now } from './schema.js';

const users = [
  { u: 'jdoe', p: 'corp123', f: 'Jane Doe', e: 'jane.doe@acme.net', s: 'active', g: 'Corporate', r: 'user', mfa: 0 },
  { u: 'jsmith', p: 'corp123', f: 'John Smith', e: 'john.smith@acme.net', s: 'active', g: 'Corporate', r: 'user', mfa: 1 },
  { u: 'mchen', p: 'corp123', f: 'Mei Chen', e: 'mei.chen@acme.net', s: 'active', g: 'Engineering', r: 'admin', mfa: 1 },
  { u: 'rpatel', p: 'corp123', f: 'Ravi Patel', e: 'ravi.patel@acme.net', s: 'active', g: 'Engineering', r: 'user', mfa: 0 },
  { u: 'akumar', p: 'corp123', f: 'Anika Kumar', e: 'anika.kumar@acme.net', s: 'active', g: 'Finance', r: 'user', mfa: 1 },
  { u: 'lwang', p: 'corp123', f: 'Li Wang', e: 'li.wang@acme.net', s: 'active', g: 'Engineering', r: 'user', mfa: 0 },
  { u: 'torres', p: 'corp123', f: 'Maria Torres', e: 'maria.torres@acme.net', s: 'active', g: 'Sales', r: 'user', mfa: 0 },
  { u: 'guest_wifi', p: 'guest123', f: 'Guest Network', e: 'noreply@acme.net', s: 'active', g: 'Guests', r: 'user', mfa: 0 },
  { u: 'cguest', p: 'ticket01', f: 'Conference Guest', e: 'noreply@acme.net', s: 'active', g: 'Guests', r: 'user', mfa: 0 },
  { u: 'printer-lobby', p: 'radius', f: 'Lobby Printer', e: 'noreply@acme.net', s: 'active', g: 'Devices', r: 'device', mfa: 0 },
  { u: 'switch-mgmt', p: 'radius', f: 'Switch Management', e: 'noreply@acme.net', s: 'active', g: 'Devices', r: 'device', mfa: 0 },
  { u: 'old-hires', p: 'corp123', f: 'Terminated Employee', e: 'old@acme.net', s: 'disabled', g: 'Corporate', r: 'user', mfa: 0 },
  { u: 'expired-cert', p: 'corp123', f: 'Cert Test User', e: 'certtest@acme.net', s: 'active', g: 'Corporate', r: 'user', mfa: 0 },
  { u: 'noperm', p: 'corp123', f: 'No Permissions', e: 'noperm@acme.net', s: 'active', g: 'Guests', r: 'user', mfa: 0 },
  { u: 'rbrown', p: 'corp123', f: 'Robert Brown', e: 'robert.brown@acme.net', s: 'active', g: 'Operations', r: 'operator', mfa: 1 },
  { u: 'srodriguez', p: 'corp123', f: 'Sofia Rodriguez', e: 'sofia@acme.net', s: 'active', g: 'Operations', r: 'operator', mfa: 0 },
  { u: 'dhansen', p: 'corp123', f: 'Daniel Hansen', e: 'dan@acme.net', s: 'active', g: 'Engineering', r: 'user', mfa: 1 },
  { u: 'tgarcia', p: 'corp123', f: 'Tomas Garcia', e: 'tomas@acme.net', s: 'suspended', g: 'Sales', r: 'user', mfa: 0 },
  { u: 'esantos', p: 'corp123', f: 'Elena Santos', e: 'elena@acme.net', s: 'active', g: 'Marketing', r: 'user', mfa: 0 },
  { u: 'wkeller', p: 'corp123', f: 'Werner Keller', e: 'werner@acme.net', s: 'active', g: 'Marketing', r: 'user', mfa: 0 },
  { u: 'secure-vpn', p: 'vpn!2026', f: 'VPN Concentrator', e: 'vpn@acme.net', s: 'active', g: 'Devices', r: 'device', mfa: 0 },
];

const phones = ['+1 415 555 0134', '+1 415 555 0142', '+44 20 7946 0958', '+49 30 901820', '+33 1 42 68 53 00', '+91 22 4918 2000', '+86 10 8532 1000', '+52 55 5000 1000', '+1 650 555 0198'];
const macs = ['02:00:56:1b:4a:11', 'a4:83:e7:2a:9b:44', 'f8:4d:89:3c:d1:66', '00:1b:44:dd:02:aa', 'b8:27:eb:54:22:90', 'cc:2d:21:77:19:02', '3c:22:fb:45:88:30', '58:38:79:aa:bb:11', 'd4:6e:0e:12:34:56', '70:5d:cc:90:12:78', 'a4:db:30:11:22:33', '9c:eb:e8:dd:ee:ff', '2c:ab:00:11:22:33', '6a:0b:3f:88:99:00', 'e8:48:b8:44:55:66', '00:e0:4c:aa:bb:cc', '5c:5a:c7:12:34:55', '3a:9e:00:ab:cd:ef', '68:5b:35:fe:dc:ba', 'c4:85:08:99:88:77', '88:c9:35:66:77:88'];

function rand(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function seed() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return;

  const insertGroup = db.prepare(
    'INSERT INTO groups (name, description, radius_attributes, created_at) VALUES (?, ?, ?, ?)'
  );
  const groupId = {};
  const groups = [
    ['Corporate', 'Standard corporate LAN access', [['Tunnel-Type', '13'], ['Tunnel-Medium-Type', '6'], ['Tunnel-Private-Group-Id', '100']]],
    ['Engineering', 'Engineering VLAN with firewall policies', [['Tunnel-Private-Group-Id', '110'], ['Filter-Id', 'eng-acl']]],
    ['Finance', 'Finance VLAN, PCI scope', [['Tunnel-Private-Group-Id', '120'], ['Filter-Id', 'fin-acl']]],
    ['Sales', 'Sales department access', [['Tunnel-Private-Group-Id', '130'], ['Idle-Timeout', '1800']]],
    ['Operations', 'Ops VLAN', [['Tunnel-Private-Group-Id', '140']]],
    ['Marketing', 'Marketing VLAN', [['Tunnel-Private-Group-Id', '150']]],
    ['Guests', 'Guest internet-only access', [['Tunnel-Private-Group-Id', '20'], ['Filter-Id', 'guest-acl'], ['WISPr-Bandwidth-Max-Down', '5120'], ['WISPr-Bandwidth-Max-Up', '1024']]],
    ['Devices', 'Non-interactive device accounts', [['Tunnel-Private-Group-Id', '200'], ['Service-Type', 'Framed-User']]],
  ];
  for (const [name, desc, attrs] of groups) {
    const res = insertGroup.run(name, desc, JSON.stringify(attrs), now());
    groupId[name] = res.lastInsertRowid;
  }

  const insertUser = db.prepare(
    `INSERT INTO users (username, password, full_name, email, phone, mac_address, status, group_id, role, mfa_enabled, notes, created_at, last_login)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  users.forEach((u, i) => {
    insertUser.run(
      u.u, u.p, u.f, u.e, rand(phones), macs[i % macs.length],
      u.s, groupId[u.g], u.r, u.mfa, '',
      new Date(Date.now() - (365 - i * 3) * 86400000).toISOString(),
      new Date(Date.now() - (i * 37) * 60000).toISOString()
    );
  });

  const insertNas = db.prepare(
    `INSERT INTO nas (name, ip, secret, type, vendor, location, description, protocols, default_vlan, enabled, status, latency_ms, packet_loss, last_seen, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const nasList = [
    ['Core Switch A', '10.0.0.1', 's3cret_a!', 'switch', 'Cisco', 'DC-East', 'Core distribution switch', 'Cisco Catalyst 9300', 100, 1, 'online', 1.8, 0, 'null', 'null'],
    ['Core Switch B', '10.0.0.2', 's3cret_b!', 'switch', 'Cisco', 'DC-East', 'Core distribution switch', 'Cisco Catalyst 9300', 100, 1, 'online', 2.1, 0, 'null', 'null'],
    ['Access Switch FL1', '10.0.10.10', 'fl1secret', 'switch', 'Cisco', 'Floor 1', 'Access switch floor 1', 'Cisco Catalyst 9200', 100, 1, 'online', 3.4, 0.2, 'null', 'null'],
    ['Access Switch FL2', '10.0.10.11', 'fl2secret', 'switch', 'Juniper', 'Floor 2', 'Access switch floor 2', 'Juniper EX3400', 100, 1, 'online', 3.9, 0, 'null', 'null'],
    ['Access Switch FL3', '10.0.10.12', 'fl3secret', 'switch', 'Aruba', 'Floor 3', 'Access switch floor 3', 'Aruba CX 6100', 100, 1, 'online', 4.2, 0.5, 'null', 'null'],
    ['AP Lobby', '10.0.20.5', 'aplobby', 'ap', 'Ruckus', 'Lobby', 'Guest Wi-Fi AP', 'Ruckus R750', 20, 1, 'online', 6.7, 0.3, 'null', 'null'],
    ['AP Conference', '10.0.20.6', 'apconf', 'ap', 'Cisco', 'Conference', 'Conference room Wi-Fi', 'Cisco Meraki MR57', 20, 1, 'online', 7.1, 1.1, 'null', 'null'],
    ['AP Cafeteria', '10.0.20.7', 'apcafe', 'ap', 'Ruckus', 'Cafeteria', 'Cafeteria Wi-Fi', 'Ruckus R750', 20, 1, 'online', 6.2, 0, 'null', 'null'],
    ['Perimeter FW', '10.0.0.253', 'fwsecret', 'vpn', 'Palo Alto', 'Edge', 'Site-to-site VPN concentrator', 'PA-5220', 140, 1, 'online', 9.8, 0.4, 'null', 'null'],
    ['Remote VPN', '10.0.0.254', 'vpnsecret', 'vpn', 'OpenVPN', 'Edge', 'Remote access VPN', 'OpenVPN AS', 140, 1, 'online', 11.3, 0.8, 'null', 'null'],
    ['Branch Office', '10.20.0.1', 'branch1', 'switch', 'Cisco', 'Branch-SFO', 'Branch office switch', 'Cisco Catalyst 9200', 100, 1, 'online', 24.6, 2.4, 'null', 'null'],
    ['Decom Rack 9', '10.0.99.99', 'legacy', 'switch', 'Netgear', 'DC-East', 'Decommissioned hardware', 'Netgear GS728', 100, 0, 'offline', 0, 100, 'null', 'null'],
  ];
  nasList.forEach(n => {
    insertNas.run(...n.slice(0, 9).map(String), ...n.slice(9));
  });

  const insertPolicy = db.prepare(
    'INSERT INTO policies (name, description, mode, enabled, rules, code, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const defaultCode = `server virtual-server default {\n    authorize {\n        filter_username\n        preprocess\n        suffix\n        eap {\n            ok = return\n        }\n        files\n        sql\n    }\n    authenticate {\n        eap\n    }\n}`;
  insertPolicy.run('Guest VLAN Assignment', 'Route guests to VLAN 20 with bandwidth limits', 'basic', 1, JSON.stringify([
    { id: 'r1', when: { field: 'nas_ip', op: 'in', value: '10.0.20.0/24' }, group: 'Guests', then: { action: 'assign_vlan', value: 20 }, enabled: true },
    { id: 'r2', when: { field: 'user_group', op: 'equals', value: 'Guests' }, group: 'Guests', then: { action: 'set_filter', value: 'guest-acl' }, enabled: true },
  ]), defaultCode, now());
  insertPolicy.run('Engineering Elevation', 'Assign engineering VLAN', 'basic', 1, JSON.stringify([
    { id: 'r1', when: { field: 'user_group', op: 'equals', value: 'Engineering' }, group: 'Engineering', then: { action: 'assign_vlan', value: 110 }, enabled: true },
    { id: 'r2', when: { field: 'user_group', op: 'equals', value: 'Engineering' }, group: 'Engineering', then: { action: 'set_filter', value: 'eng-acl' }, enabled: true },
  ]), defaultCode, now());
  insertPolicy.run('ACL Enforcement', 'Filter-ID enforcement for restricted groups', 'basic', 1, JSON.stringify([
    { id: 'r1', when: { field: 'user_group', op: 'equals', value: 'Guests' }, group: 'Guests', then: { action: 'reject', value: 'ACL Denied' }, enabled: false },
  ]), defaultCode, now());
  insertPolicy.run('Wired NAC Policy', 'Manual unlang policy for wired NAC', 'advanced', 1, JSON.stringify([]), `policy wired_nac {\n    if (NAS-Port-Type == Ethernet && User-Name !~ /^$/i) {\n        update reply {\n            Tunnel-Type = 13\n            Tunnel-Medium-Type = 6\n            Tunnel-Private-Group-Id = "100"\n        }\n    }\n}`, now());

  const insertCert = db.prepare(
    `INSERT INTO certificates (cert_type, cn, serial, status, subject, issuer, issued_at, expires_at, auto_renew, key_usage, owner, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const iso = (d) => new Date(d).toISOString();
  const certs = [
    ['ca', 'ACME Root CA', 'B3:2A:1F:00:9D', 'valid', 'CN=ACME Root CA', 'CN=ACME Root CA', iso(Date.now() - 730 * 86400000), iso(Date.now() + 730 * 86400000), 1, 'CRL Sign, Key Cert Sign, Digital Signature', 'Console', 'null'],
    ['server', 'radius.acme.net', '9F:41:22:BB:01', 'valid', 'CN=radius.acme.net', 'CN=ACME Root CA', iso(Date.now() - 45 * 86400000), iso(Date.now() + 285 * 86400000), 1, 'Digital Signature, Key Encipherment', 'radius1', 'null'],
    ['server', 'radius2.acme.net', '8C:77:01:DE:22', 'valid', 'CN=radius2.acme.net', 'CN=ACME Root CA', iso(Date.now() - 120 * 86400000), iso(Date.now() + 210 * 86400000), 0, 'Digital Signature, Key Encipherment', 'radius2', 'null'],
    ['server', 'eduroam.acme.net', '6B:1A:90:CF:34', 'valid', 'CN=eduroam.acme.net', 'CN=ACME Root CA', iso(Date.now() - 20 * 86400000), iso(Date.now() + 310 * 86400000), 1, 'Digital Signature, Key Encipherment', 'radius1', 'null'],
    ['client', 'jdoe', '5D:3E:09:AA:78', 'valid', 'CN=jdoe', 'CN=ACME Root CA', iso(Date.now() - 60 * 86400000), iso(Date.now() + 240 * 86400000), 1, 'Digital Signature, Key Encipherment', 'jdoe', 'null'],
    ['client', 'jsmith', '7A:11:3C:B4:55', 'valid', 'CN=jsmith', 'CN=ACME Root CA', iso(Date.now() - 90 * 86400000), iso(Date.now() + 30 * 86400000), 1, 'Digital Signature', 'jsmith', 'null'],
    ['client', 'mchen', '11:BE:2D:90:67', 'valid', 'CN=mchen', 'CN=ACME Root CA', iso(Date.now() - 10 * 86400000), iso(Date.now() + 300 * 86400000), 0, 'Digital Signature', 'mchen', 'null'],
    ['client', 'expired-cert', '00:AA:11:22:33', 'expired', 'CN=expired-cert', 'CN=ACME Root CA', iso(Date.now() - 400 * 86400000), iso(Date.now() - 10 * 86400000), 0, 'Digital Signature', 'expired-cert', 'null'],
    ['client', 'decom-laptop', 'C4:5D:6E:10:88', 'revoked', 'CN=decom-laptop', 'CN=ACME Root CA', iso(Date.now() - 300 * 86400000), iso(Date.now() + 60 * 86400000), 0, 'Digital Signature', 'decom-laptop', 'null'],
    ['client', 'lwang', '44:90:3F:1C:AA', 'valid', 'CN=lwang', 'CN=ACME Root CA', iso(Date.now() - 15 * 86400000), iso(Date.now() + 90 * 86400000), 1, 'Digital Signature, Key Encipherment', 'lwang', 'null'],
  ];
  certs.forEach(c => insertCert.run(...c));

  const insertKey = db.prepare('INSERT INTO api_keys (name, key, role, created_at, last_used_at) VALUES (?, ?, ?, ?, ?)');
  insertKey.run('Captive Portal Sync', 'fr_' + 'a1b2c3d4e5f6a7b8c9d0', 'write', now(), new Date(Date.now() - 5 * 60000).toISOString());
  insertKey.run('NOC Readonly', 'fr_' + 'f0e1d2c3b4a59688776', 'readonly', now(), new Date(Date.now() - 2 * 60000).toISOString());
  insertKey.run('CI Pipeline', 'fr_' + '0f0f0f0f0f0f0f0f0f0f', 'write', now(), null);

  const insertNode = db.prepare(
    'INSERT INTO cluster_nodes (name, host, role, status, load_pct, memory_pct, radius_instances, last_heartbeat) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertNode.run('radius1', 'radius1.acme.net', 'active', 'online', 18.4, 42.1, 4, now());
  insertNode.run('radius2', 'radius2.acme.net', 'active', 'online', 23.7, 51.3, 4, now());
  insertNode.run('radius3', 'radius3.acme.net', 'standby', 'online', 5.2, 33.0, 2, now());
  insertNode.run('radius-legacy', 'legacy.acme.net', 'active', 'degraded', 74.2, 88.9, 1, now());

  const insertDb = db.prepare(
    'INSERT INTO db_connections (name, db_type, host, port, database, username, status, latency_ms, connected_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  );
  insertDb.run('Primary Auth DB', 'postgresql', 'pg-auth.acme.net', 5432, 'radius', 'radius_user', 'connected', 1.4, now());
  insertDb.run('Accounting Replica', 'postgresql', 'pg-acct.acme.net', 5432, 'radacct', 'radacct_ro', 'connected', 2.8, now());
  insertDb.run('Cache Pool', 'redis', 'redis.acme.net', 6379, '0', 'default', 'connected', 0.6, now());
  insertDb.run('Legacy User Store', 'mysql', 'mysql-legacy.acme.net', 3306, 'radius', 'radius_legacy', 'degraded', 44.0, now());
}
