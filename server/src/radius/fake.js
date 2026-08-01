const SYSTEMD_RUNNING = `● radiusd.service - FreeRADIUS high performance RADIUS server
     Loaded: loaded (/usr/lib/systemd/system/radiusd.service; enabled; preset: enabled)
     Active: active (running) since Thu 2026-08-01 09:12:45 UTC; 1h 23min ago
   Main PID: 48211 (radiusd)
      Tasks: 12 (limit: 2311)
     Memory: 41.2M
        CPU: 14ms
     CGroup: /system.slice/radiusd.service
             └─48211 /usr/sbin/radiusd -f -l stdout`;

const CONFIG_OK = `FreeRADIUS Version 3.2.5
Copyright (C) 1999-2025 The FreeRADIUS server project
Reading config file /etc/freeradius/3.0/radiusd.conf
Including configuration file /etc/freeradius/3.0/policy.conf
...
  Including dictionary file /usr/share/freeradius/dictionary
Listening on auth address * port 1812
Listening on acct address * port 1813
Configuration is OK`;

const CONFIG_ERROR = `FreeRADIUS Version 3.2.5
Reading config file /etc/freeradius/3.0/radiusd.conf
/etc/freeradius/3.0/sites-enabled/default:22: Failed to parse "update" directive
/etc/freeradius/3.0/policy.d/accounting:45: Unknown attribute "Tunnel-Typo"
Errors reading or parsing configuration file.`;

const LOG_LINES = `(0) Sat Aug  1 10:41:02 2026 : Auth: Login OK: [jdoe] (from client nas-1 port 1 cli 00:11:22:33:44:55)
(0) Sat Aug  1 10:41:05 2026 : Auth: Login incorrect: [jdoe] (from client nas-1 port 1 cli 00:11:22:33:44:55)
(0) Sat Aug  1 10:41:09 2026 : Auth: Login OK: [guest_wifi] (from client nas-2 port 3 cli aa:bb:cc:dd:ee:ff)`;

const RADC_AUTH_ACCEPT = `Sent Access-Request Id 3 from 192.168.56.101:48123 to 192.168.56.101:1812 length 96
	User-Name = "jdoe"
	User-Password = "corp123"
Received response ID 3, code = Access-Accept, length = 74
	Reply-Message = "Welcome to the network"
	Session-Timeout = 3600
	Tunnel-Type:0 = VLAN (13)
	Tunnel-Medium-Type:0 = IEEE-802 (6)
	Tunnel-Private-Group-Id:0 = "100"`;

const PING_OUT = `PING 10.0.0.1 (10.0.0.1) 56(84) bytes of data.
64 bytes from 10.0.0.1: icmp_seq=1 ttl=64 time=1.42 ms
64 bytes from 10.0.0.1: icmp_seq=2 ttl=64 time=1.28 ms

--- 10.0.0.1 ping statistics ---
2 packets transmitted, 2 received, 0% packet loss, time 1002ms
rtt min/avg/max/mdev = 1.280/1.350/1.420/0.070 ms`;

export function createFakeVm() {
  const calls = [];
  const vm = {
    calls,
    configInvalid: false,
    async exec(command, opts = {}) {
      calls.push({ command, stdin: opts.stdin });
      if (command.includes('systemctl status')) return { code: 0, stdout: SYSTEMD_RUNNING, stderr: '' };
      if (command.includes('systemctl restart')) return { code: 0, stdout: '', stderr: '' };
      if (command.includes('-C')) {
        return vm.failConfigCheck
          ? { code: 127, stdout: '', stderr: 'bash: line 1: sudofreeradius: command not found' }
          : vm.configInvalid
            ? { code: 1, stdout: CONFIG_ERROR, stderr: '' }
            : { code: 0, stdout: CONFIG_OK, stderr: '' };
      }
      if (command.startsWith('tail ')) return { code: 0, stdout: LOG_LINES, stderr: '' };
      if (command.includes('radclient')) return { code: 0, stdout: RADC_AUTH_ACCEPT, stderr: '' };
      if (command.includes('ping ')) return { code: 0, stdout: PING_OUT, stderr: '' };
      return { code: 0, stdout: '', stderr: `unhandled command: ${command}` };
    },
  };
  return vm;
}
