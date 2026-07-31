import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, fmtBytes, fmtTime } from '../api/client.js';
import { Badge, statusTone, Table } from '../components/ui.jsx';
import { BarChart, LineChart } from '../components/charts.jsx';

export default function AccountingPage() {
  const [params] = useSearchParams();
  const [stats, setStats] = useState(null);
  const [daily, setDaily] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [topUsers, setTopUsers] = useState([]);
  const [topNas, setTopNas] = useState([]);
  const [hourly, setHourly] = useState([]);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState(params.get('user') || '');

  const load = () => {
    api('/accounting/stats').then(setStats).catch(() => {});
    api('/accounting/daily?days=7').then(setDaily).catch(() => {});
    api('/accounting/top-users').then(setTopUsers).catch(() => {});
    api('/accounting/top-nas').then(setTopNas).catch(() => {});
    api('/accounting/hourly?hours=24').then(setHourly).catch(() => {});
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const t = setTimeout(() => api(`/accounting/sessions?status=${status}&q=${encodeURIComponent(q)}`).then(setSessions).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [status, q]);

  return (
    <div>
      <div className="page-head">
        <div><h1>Accounting</h1><div className="sub">SQL session history, data usage and analytics</div></div>
        <div className="actions"><button className="btn" onClick={load}>Refresh</button></div>
      </div>

      <div className="grid c4 mb">
        <div className="card kpi"><h3>Total Sessions</h3><div className="stat">{stats?.totalSessions ?? '–'}</div><span className="stat-label">historical records</span></div>
        <div className="card kpi"><h3>Active Now</h3><div className="stat" style={{ color: 'var(--green)' }}>{stats?.activeSessions ?? '–'}</div><span className="stat-label">concurrent</span></div>
        <div className="card kpi"><h3>Total Data</h3><div className="stat" style={{ color: 'var(--blue)' }}>{fmtBytes(stats?.totalBytes)}</div><span className="stat-label">in + out</span></div>
        <div className="card kpi"><h3>Avg Session</h3><div className="stat" style={{ fontSize: 22 }}>{stats?.avgDurationSec ? Math.round(stats.avgDurationSec / 60) + ' min' : '–'}</div><span className="stat-label">{fmtBytes(stats?.todayBytes)} today</span></div>
      </div>

      <div className="grid c2 mb">
        <div className="card">
          <h3>Daily Data Usage (7 days)</h3>
          <BarChart data={daily.map(d => ({ label: d.day.slice(5), value: Math.round(d.bytes / 1024 / 1024) }))}
            color="blue" yFmt={(v) => v + 'MB'} labelKey="label" valueKey="value" height={170} />
        </div>
        <div className="card">
          <h3>Requests per Hour (24h)</h3>
          <LineChart data={hourly} series={[{ key: 'sessions', name: 'Sessions', color: 'cyan' }]} height={170}
            labels={(d) => new Date(d.hour).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} />
        </div>
      </div>

      <div className="card mb">
        <h3>Session History</h3>
        <div className="row mb">
          <input className="input flex1" placeholder="Search username, MAC, session ID…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" style={{ width: 160 }} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option><option value="active">active</option><option value="ended">ended</option>
          </select>
        </div>
        <Table columns={[
          { key: 'username', label: 'User', render: r => <b>{r.username}</b> },
          { key: 'acct_session_id', label: 'Session ID', render: r => <span className="mono faint">{r.acct_session_id}</span> },
          { key: 'nas_name', label: 'NAS', render: r => <span className="mono">{r.nas_name || r.nas_ip}</span> },
          { key: 'vlan', label: 'VLAN', render: r => <span className="mono">{r.vlan}</span> },
          { key: 'started_at', label: 'Started', render: r => fmtTime(r.started_at) },
          { key: 'ended_at', label: 'Ended', render: r => r.ended_at ? fmtTime(r.ended_at) : <Badge tone="green" dot>active</Badge> },
          { key: 'traffic', label: 'Data', render: r => <><b>{fmtBytes((r.bytes_in || 0) + (r.bytes_out || 0))}</b><div className="faint" style={{ fontSize: 11 }}>↓ {fmtBytes(r.bytes_in)} ↑ {fmtBytes(r.bytes_out)}</div></> },
        ]} rows={sessions} empty="No sessions found" />
      </div>

      <div className="grid c2">
        <div className="card">
          <h3>Top Users by Traffic</h3>
          {topUsers.map((u, i) => (
            <div key={i} className="row mb" style={{ justifyContent: 'space-between' }}>
              <div className="row"><span className="faint mono" style={{ width: 18 }}>{i + 1}</span><b>{u.username}</b><span className="faint">{u.sessions} sessions</span></div>
              <span className="mono">{fmtBytes(u.bytes)}</span>
            </div>
          ))}
        </div>
        <div className="card">
          <h3>Top NAS by Traffic</h3>
          {topNas.map((n, i) => (
            <div key={i} className="row mb" style={{ justifyContent: 'space-between' }}>
              <div className="row"><span className="faint mono" style={{ width: 18 }}>{i + 1}</span><b>{n.nas_name || n.nas_ip}</b><span className="mono faint">{n.nas_ip}</span></div>
              <span className="mono">{fmtBytes(n.bytes)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
