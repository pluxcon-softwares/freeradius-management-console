const FILE_LINE_RE = /^(.+?):(\d+):\s*(.*)$/;

export function parseSystemctlStatus(output) {
  const active = (output.match(/Active:\s*([^\n]+)/) || [])[1]?.trim() || '';
  let status = 'unknown';
  if (/active \(running\)/.test(active)) status = 'running';
  else if (/activating/.test(active)) status = 'restarting';
  else if (/failed/.test(active)) status = 'failed';
  else if (/inactive \(dead\)/.test(active) || /inactive/.test(active)) status = 'stopped';
  else if (/active \(exited\)/.test(active)) status = 'stopped';
  const pid = Number((output.match(/Main PID:\s*(\d+)/) || [])[1] || (output.match(/process\s+(\d+)/) || [])[1] || 0);
  const since = (output.match(/since\s+([^;]+);/) || output.match(/since\s+(.+)$/m) || [])[1]?.trim() || null;
  return { status, pid: pid || undefined, since };
}

export function parseRadiusdC(output) {
  const errors = [];
  const warnings = [];
  const lines = output.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    if (/warning/i.test(line)) {
      const m = line.match(FILE_LINE_RE);
      warnings.push(m ? { file: m[1], line: Number(m[2]), message: m[3] || line.trim() } : { message: line.trim() });
      continue;
    }
    const m = line.match(FILE_LINE_RE);
    if (m) {
      const file = m[1].trim();
      const isError = !/config(uration)?\s+(file|ok)|loading|including|welcome|debug|modules|reading/i.test(line);
      if (isError) errors.push({ file, line: Number(m[2]), message: m[3] || line.trim() });
    }
  }
  const valid = errors.length === 0;
  return { valid, errors, warnings };
}

export function parseRadclient(output) {
  const received = (output.match(/Received response ID \d+, code = (Access-\w+)/) || [])[1];
  const attributes = [];
  for (const line of output.split('\n')) {
    const m = line.match(/^\s+([A-Za-z0-9:.-]+)\s*=\s*(.*?)\s*$/);
    if (m) attributes.push([m[1].split(':')[0], m[2].replace(/^"(.*)"$/, '$1')]);
  }
  const replyMessage = attributes.find(a => a[0] === 'Reply-Message')?.[1] || null;
  const noResponse = /no response|timeout|timed out/i.test(output) && !received;
  return {
    type: received || (noResponse ? 'no-response' : 'unknown'),
    attributes,
    replyMessage,
    noResponse,
  };
}

export function parseRadiusLogLine(line) {
  const tsMatch = line.match(/^\(\d+\)\s+(\w{3}\s+\w{3}\s+\d+\s+\d+:\d+:\d+\s+\d{4})/);
  const userMatch = line.match(/\[([^\]]+)\]/);
  const msg = line.replace(/^\(\d+\)\s+\w{3}\s+\w{3}\s+\d+\s+\d+:\d+:\d+\s+\d{4}\s*:\s*/, '');
  let packet_type = 'info';
  if (/Login OK|Sent Access-Accept/i.test(msg)) packet_type = 'Access-Accept';
  else if (/Login incorrect|Rejecting user|Sent Access-Reject/i.test(msg)) packet_type = 'Access-Reject';
  else if (/Sent Access-Challenge|challenge/i.test(msg)) packet_type = 'Access-Challenge';
  return {
    ts: tsMatch ? new Date(tsMatch[1]).toISOString() : new Date().toISOString(),
    packet_type,
    username: userMatch?.[1] || null,
    message: msg || line,
    level: packet_type === 'Access-Accept' ? 'accept' : packet_type === 'Access-Reject' ? 'reject' : packet_type === 'Access-Challenge' ? 'challenge' : 'info',
  };
}

export function parsePing(output, code) {
  const avg = (output.match(/min\/avg\/max.*?=\s*[\d.]+\/([\d.]+)\//) || output.match(/time[=<]([\d.]+)/) || [])[1];
  const lossMatch = output.match(/(\d+(?:\.\d+)?)% packet loss/);
  return {
    reachable: code === 0,
    latencyMs: avg ? parseFloat(avg) : null,
    packetLoss: lossMatch ? parseFloat(lossMatch[1]) : code === 0 ? 0 : 100,
  };
}
