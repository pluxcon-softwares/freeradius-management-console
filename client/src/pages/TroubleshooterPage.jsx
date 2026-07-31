import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, useWebSocket, fmtTime, fmtBytes } from '../api/client.js';
import { Badge, statusTone, Table, useToast, Spinner, Field } from '../components/ui.jsx';

function useLiveLogs(initial) {
  const [logs, setLogs] = useState(initial);
  const ref = useRef(initial);
  useEffect(() => { ref.current = initial; }, [initial]);
  useWebSocket((msg) => {
    if (msg.type === 'auth' || (msg.type === 'log' && msg.entry.tag === 'radacct')) {
      const entry = msg.type === 'auth' ? {
        ts: msg.packet.ts, packet_type: msg.packet.type, username: msg.packet.username, nas_ip: msg.packet.nas_ip,
        mac: msg.packet.mac, reply_message: msg.packet.reply_message, reject_reason: msg.packet.reject_reason,
        response_time_ms: msg.packet.response_time_ms, attributes: msg.packet.attributes || [],
      } : msg.entry;
      ref.current = [entry, ...ref.current].slice(0, 300);
      setLogs(ref.current);
    }
  });
  return logs;
}

function LiveLogTable({ logs, q, filter }) {
  const [expanded, setExpanded] = useState(null);
  const filtered = logs.filter(l => {
    if (filter && l.packet_type !== filter) return false;
    if (q && !(`${l.username} ${l.nas_ip} ${l.mac} ${l.reject_reason || ''}`.toLowerCase().includes(q.toLowerCase()))) return false;
    return true;
  });
  const tone = (t) => t === 'Access-Accept' ? 'green' : t === 'Access-Reject' ? 'red' : t === 'Access-Challenge' ? 'yellow' : 'blue';
  return (
    <div className="table-wrap" style={{ maxHeight: 420, overflow: 'auto' }}>
      <table className="tbl">
        <thead><tr><th>Time</th><th>Type</th><th>User</th><th>NAS</th><th>Reply / Reason</th><th>ms</th></tr></thead>
        <tbody>
          {filtered.slice(0, 100).map((l, i) => (
            <tr key={l.ts + i} style={{ cursor: 'pointer' }} onClick={() => setExpanded(expanded === i ? null : i)}>
              <td className="mono faint" style={{ whiteSpace: 'nowrap' }}>{fmtTime(l.ts)}</td>
              <td><Badge tone={tone(l.packet_type)} dot>{l.packet_type}</Badge></td>
              <td><b>{l.username}</b></td>
              <td className="mono">{l.nas_ip}</td>
              <td>{l.packet_type === 'Access-Reject' ? <span style={{ color: 'var(--red)' }}>{l.reject_reason}</span> : <span className="muted">{l.reply_message}</span>}</td>
              <td className="mono">{l.response_time_ms?.toFixed?.(1) ?? l.response_time_ms}</td>
            </tr>
          ))}
          {filtered.length === 0 && <tr><td colSpan="6"><div className="empty">No matching log entries</div></td></tr>}
          {expanded != null && filtered[expanded] && (
            <tr style={{ background: 'var(--bg-elev)' }}>
              <td colSpan="6" style={{ padding: '12px 16px' }}>
                <div className="faint" style={{ fontSize: 11, marginBottom: 6 }}>RAW RADIUS ATTRIBUTES</div>
                <div className="mono" style={{ fontSize: 12 }}>
                  {filtered[expanded].attributes?.length ? filtered[expanded].attributes.map((a, i) => (
                    <div key={i} style={{ color: 'var(--cyan)' }}>{a.name} = <span style={{ color: 'var(--text)' }}>{a.value}</span></div>
                  )) : <span className="faint">(no attributes captured for this packet)</span>}
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function ServiceConsole() {
  const [lines, setLines] = useState([]);
  const ref = useRef([]);
  useWebSocket((msg) => {
    if (msg.type === 'log' && ['radiusd', 'radclient', 'radcoa'].includes(msg.entry.tag)) {
      const line = { ...msg.entry };
      ref.current = [line, ...ref.current].slice(0, 200);
      setLines(ref.current);
    }
    if (msg.type === 'service') {
      const state = msg.state;
      ref.current = [{ ts: new Date().toISOString(), level: 'info', tag: 'console', message: state.status === 'running' ? `radiusd running (pid ${state.pid})` : state.status === 'restarting' ? 'Reload in progress…' : 'Service stopped' }, ...ref.current].slice(0, 200);
      setLines(ref.current);
    }
  });
  const levelClass = (l) => `lg-${l.level}`;
  return (
    <div className="log-console" style={{ height: 420 }}>
      {lines.length === 0 ? <div className="faint">Waiting for radiusd output… (traffic is simulated live)</div> : lines.map((l, i) => (
        <div key={l.ts + i} className="ln">
          <span className="faint">{new Date(l.ts).toLocaleTimeString([], { hour12: false })}</span>{' '}
          <span className={levelClass(l.level)}>[{l.level}]</span>{' '}
          <span className="faint">{l.tag}:</span> {l.message}
        </div>
      ))}
    </div>
  );
}

function AuthSimulator() {
  const [nas, setNas] = useState([]);
  const [form, setForm] = useState({ username: 'jdoe', password: 'corp123', nasIp: '', eapMethod: 'EAP-PEAP', mac: 'a4:83:e7:2a:9b:44' });
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const toast = useToast();
  useEffect(() => { api('/nas').then(n => { setNas(n); if (!form.nasIp) setForm(f => ({ ...f, nasIp: n[0]?.ip || '' })); }).catch(() => {}); }, []);

  const run = async () => {
    setRunning(true); setResult(null);
    await new Promise(r => setTimeout(r, 500));
    try {
      const res = await api('/troubleshooter/simulate', { method: 'POST', body: JSON.stringify(form) });
      setResult(res);
      toast(`${res.type} in ${res.responseTimeMs}ms — ${res.decisions} decision steps`, res.accepted ? 'success' : res.type === 'Access-Challenge' ? 'warn' : 'error');
    } catch (e) { toast(e.message, 'error'); }
    setRunning(false);
  };

  const stepTone = (s) => s === 'ok' ? 'green' : s === 'warn' ? 'yellow' : 'red';

  return (
    <div className="card">
      <h3>Auth Simulator · radtest</h3>
      <div className="grid c2">
        <Field label="NAS Device"><select className="input" value={form.nasIp} onChange={(e) => setForm(f => ({ ...f, nasIp: e.target.value }))}>
          {nas.map(n => <option key={n.id} value={n.ip}>{n.name} ({n.ip})</option>)}
        </select></Field>
        <Field label="EAP Method"><select className="input" value={form.eapMethod} onChange={(e) => setForm(f => ({ ...f, eapMethod: e.target.value }))}>
          <option>EAP-PEAP</option><option>EAP-TLS</option><option>EAP-TTLS</option><option>PAP</option><option>MSCHAPv2</option>
        </select></Field>
        <Field label="Username"><input className="input mono" value={form.username} onChange={(e) => setForm(f => ({ ...f, username: e.target.value }))} /></Field>
        <Field label="Password"><input className="input mono" type="password" value={form.password} onChange={(e) => setForm(f => ({ ...f, password: e.target.value }))} /></Field>
      </div>
      <button className="btn primary mb" disabled={running} onClick={run}>{running ? <Spinner /> : 'Fire Test Packet'}</button>

      {result && (
        <div>
          <div className="row mb">
            <Badge tone={result.type === 'Access-Accept' ? 'green' : result.type === 'Access-Challenge' ? 'yellow' : 'red'} dot>{result.type}</Badge>
            <span className="mono muted">{result.responseTimeMs} ms</span>
            <span className="muted">·</span>
            <span className="muted">reply: <span className="mono">{result.replyMessage}</span></span>
            {result.rejectReason && <><span className="muted">·</span><span className="muted">reason: <span className="mono">{result.rejectReason}</span></span></>}
          </div>
          <div className="faint" style={{ fontSize: 11, marginBottom: 8 }}>SERVER DECISION TREE ({result.decisions} steps)</div>
          <div className="timeline">
            {result.steps.map((s, i) => (
              <div key={i} className={`tl-item ${stepTone(s.status)}`}>
                <div className="row">
                  <span className="dot" style={{ background: `var(--${stepTone(s.status)})` }} />
                  <b style={{ fontSize: 12.5 }}>{s.title}</b>
                  {i === result.steps.length - 1 && <Badge tone={result.type === 'Access-Accept' ? 'green' : result.type === 'Access-Challenge' ? 'yellow' : 'red'}>{result.type}</Badge>}
                </div>
                <div className="muted" style={{ fontSize: 12 }}>{s.detail}</div>
                {s.attrs?.length > 0 && (
                  <div className="mono" style={{ fontSize: 11, color: 'var(--cyan)', marginTop: 3 }}>
                    {s.attrs.map((a, j) => <span key={j}>{a.name}={a.value} </span>)}
                  </div>
                )}
              </div>
            ))}
          </div>
          {result.attributes?.length > 0 && (
            <div className="card mt" style={{ background: 'var(--green-bg)' }}>
              <b style={{ color: 'var(--green)' }}>Access-Accept attributes</b>
              {result.attributes.map((a, i) => <div key={i} className="mono" style={{ fontSize: 12 }}>{a[0]} = {a[1]}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ActiveSessions() {
  const [sessions, setSessions] = useState([]);
  const toast = useToast();
  const load = () => api('/troubleshooter/sessions?status=active').then(setSessions).catch(() => {});
  useEffect(() => { load(); }, []);
  useWebSocket((msg) => { if (msg.type === 'session' && ['started', 'ended'].includes(msg.action)) load(); });

  const kill = async (s) => {
    if (!window.confirm(`Force-drop session ${s.acct_session_id}? A CoA Disconnect-Request will be sent to ${s.nas_ip}.`)) return;
    const r = await api(`/troubleshooter/sessions/${s.acct_session_id}/disconnect`, { method: 'POST' });
    toast(r.message || `Disconnect-Request sent`, 'warn');
    load();
  };

  return (
    <div className="card">
      <h3>Active Sessions — Session Killer</h3>
      <Table columns={[
        { key: 'username', label: 'User', render: r => <b>{r.username}</b> },
        { key: 'acct_session_id', label: 'Session', render: r => <span className="mono faint">{r.acct_session_id}</span> },
        { key: 'nas_ip', label: 'NAS', render: r => <span className="mono">{r.nas_ip}</span> },
        { key: 'vlan', label: 'VLAN', render: r => <span className="mono">{r.vlan}</span> },
        { key: 'traffic', label: 'Traffic', render: r => <span className="mono">{fmtBytes((r.bytes_in || 0) + (r.bytes_out || 0))}</span> },
        { key: 'age', label: 'Started', render: r => <span className="mono faint">{fmtTime(r.started_at)}</span> },
        { key: 'kill', label: '', render: r => <button className="btn sm danger" onClick={() => kill(r)}>CoA Drop</button> },
      ]} rows={sessions} empty="No active sessions" />
    </div>
  );
}

export default function TroubleshooterPage() {
  const [params] = useSearchParams();
  const [logFilter, setLogFilter] = useState('');
  const [q, setQ] = useState('');
  const [tab, setTab] = useState(params.get('simulate') ? 'sim' : 'logs');
  const [initialLogs, setInitialLogs] = useState([]);
  const logs = useLiveLogs(initialLogs);

  useEffect(() => { api('/troubleshooter/logs?limit=120').then(setInitialLogs).catch(() => {}); }, []);
  useEffect(() => { if (params.get('simulate')) setTab('sim'); }, [params]);

  return (
    <div>
      <div className="page-head">
        <div><h1>Troubleshooter</h1><div className="sub">Live logs · auth testing · session control — actionable telemetry</div></div>
        <div className="actions">
          <div className="tabs" style={{ margin: 0 }}>
            <button className={`tab ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>Live Logs</button>
            <button className={`tab ${tab === 'sim' ? 'active' : ''}`} onClick={() => setTab('sim')}>Auth Simulator</button>
            <button className={`tab ${tab === 'sessions' ? 'active' : ''}`} onClick={() => setTab('sessions')}>Sessions</button>
            <button className={`tab ${tab === 'console' ? 'active' : ''}`} onClick={() => setTab('console')}>radiusd Console</button>
          </div>
        </div>
      </div>

      {tab === 'logs' && (
        <>
          <div className="row mb">
            <input className="input flex1" placeholder="Filter by user, NAS IP, MAC, reason…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input" style={{ width: 180 }} value={logFilter} onChange={(e) => setLogFilter(e.target.value)}>
              <option value="">All packet types</option>
              <option>Access-Accept</option><option>Access-Reject</option><option>Access-Challenge</option><option>Access-Request</option>
            </select>
            <Badge tone="green" dot>live</Badge>
          </div>
          <LiveLogTable logs={logs} q={q} filter={logFilter} />
        </>
      )}
      {tab === 'sim' && <AuthSimulator />}
      {tab === 'sessions' && <ActiveSessions />}
      {tab === 'console' && <ServiceConsole />}
    </div>
  );
}
