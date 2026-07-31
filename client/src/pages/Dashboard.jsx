import { useEffect, useMemo, useRef, useState } from 'react';
import { api, useWebSocket, fmtUptime } from '../api/client.js';
import { Badge, statusTone } from '../components/ui.jsx';
import { LineChart, DonutChart, Gauge, BarChart } from '../components/charts.jsx';

function useLiveTraffic() {
  const [series, setSeries] = useState([]);
  const prev = useRef({ accepts: 0, rejects: 0, challenges: 0, requests: 0 });
  const bucket = useRef(null);
  const timer = useRef(null);

  useEffect(() => {
    api('/dashboard/series').then((rows) => {
      if (rows.length === 0) return;
      const last = rows[rows.length - 1];
      bucket.current = last.ts;
      setSeries(rows.slice(-40));
    }).catch(() => {});
  }, []);

  useWebSocket((msg) => {
    if (msg.type !== 'stats') return;
    const s = msg.stats;
    const d = { accepts: s.accepts - prev.current.accepts, rejects: s.rejects - prev.current.rejects, challenges: s.challenges - prev.current.challenges, requests: s.requests - prev.current.requests };
    prev.current = { accepts: s.accepts, rejects: s.rejects, challenges: s.challenges, requests: s.requests };
    const now = new Date();
    const key = now.toISOString().slice(0, 16);
    setSeries((arr) => {
      const copy = [...arr];
      if (bucket.current === key) {
        const last = copy[copy.length - 1];
        if (last) {
          last.accepts += d.accepts; last.rejects += d.rejects; last.challenges += d.challenges; last.requests += d.requests;
        }
      } else {
        bucket.current = key;
        copy.push({ ts: now.toISOString(), accepts: d.accepts, rejects: d.rejects, challenges: d.challenges, requests: d.requests });
        if (copy.length > 40) copy.shift();
      }
      return copy;
    });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSeries(arr => [...arr]), 300);
  });
  return series;
}

export default function Dashboard() {
  const [summary, setSummary] = useState(null);
  const [rejects, setRejects] = useState([]);
  const [nas, setNas] = useState([]);
  const [traffic, setTraffic] = useState([]);
  const series = useLiveTraffic();

  const refresh = () => {
    api('/dashboard/summary').then(setSummary).catch(() => {});
    api('/dashboard/reject-reasons?days=1').then(setRejects).catch(() => {});
    api('/dashboard/nas-health').then(setNas).catch(() => {});
    api('/dashboard/traffic?days=7').then(setTraffic).catch(() => {});
  };
  useEffect(() => { refresh(); const t = setInterval(refresh, 30000); return () => clearInterval(t); }, []);

  useWebSocket((msg) => {
    if (msg.type === 'stats') setSummary(s => s ? { ...s, activeSessions: msg.stats.activeSessions, service: msg.stats.service } : s);
  });

  const chartSeries = useMemo(() => [
    { key: 'accepts', name: 'Access-Accept', color: 'green' },
    { key: 'rejects', name: 'Access-Reject', color: 'red' },
    { key: 'challenges', name: 'Challenge', color: 'yellow' },
  ], []);

  const totalAuth = (summary?.acceptsToday || 0) + (summary?.rejectsToday || 0) + (summary?.challengesToday || 0);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <div className="sub">Cluster health · authentication throughput · NAS status</div>
        </div>
        <div className="actions">
          <Badge tone={statusTone(summary?.health)} dot>{summary?.health === 'healthy' ? 'Healthy' : 'Degraded'}</Badge>
          <button className="btn" onClick={refresh}>Refresh</button>
        </div>
      </div>

      <div className="grid c4 mb">
        <div className="card kpi">
          <h3>Active Sessions</h3>
          <div className="stat" style={{ color: 'var(--blue)' }}>{summary?.activeSessions ?? '–'}</div>
          <span className="stat-label">current concurrent connections</span>
        </div>
        <div className="card kpi">
          <h3>Auth Accept Rate</h3>
          <div className="stat" style={{ color: 'var(--green)' }}>{summary?.acceptRate ?? '–'}%</div>
          <span className="stat-label">{summary?.acceptsToday ?? 0} accepts / {summary?.rejectsToday ?? 0} rejects today</span>
        </div>
        <div className="card kpi">
          <h3>Total Requests</h3>
          <div className="stat">{totalAuth}</div>
          <span className="stat-label">{summary?.challengesToday ?? 0} challenges (MFA pending)</span>
        </div>
        <div className="card kpi">
          <h3>Service Uptime</h3>
          <div className="stat" style={{ color: 'var(--green)' }}>{fmtUptime(summary?.uptimeSec || 0)}</div>
          <span className="stat-label">radiusd {summary?.service} · {summary?.nodes?.length ?? 0} cluster nodes</span>
        </div>
      </div>

      <div className="grid c2 mb">
        <div className="card">
          <h3>Auth Health · Accept vs Reject (last hour)</h3>
          <LineChart data={series} series={chartSeries} height={210}
            yFmt={(v) => v}
            labels={(d) => new Date(d.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} />
        </div>
        <div className="card">
          <h3>Top Reject Reasons (24h)</h3>
          <DonutChart data={rejects.map((r, i) => ({ label: r.reject_reason, value: r.c, color: ['red', 'yellow', 'purple', 'blue', 'gray'][i % 5] }))}
            centerLabel={String(rejects.reduce((s, r) => s + r.c, 0))} centerSub="rejections" />
        </div>
      </div>

      <div className="grid c2">
        <div className="card">
          <h3>NAS Health</h3>
          <div className="table-wrap" style={{ border: 'none', background: 'transparent' }}>
            <table className="tbl">
              <thead><tr><th>Device</th><th>Type</th><th>Status</th><th>Latency</th><th>Loss</th></tr></thead>
              <tbody>
                {nas.map(n => (
                  <tr key={n.id}>
                    <td><b>{n.name}</b><div className="faint mono">{n.ip}</div></td>
                    <td><span className="pill">{n.type}</span></td>
                    <td><Badge tone={statusTone(n.status)} dot>{n.status}</Badge></td>
                    <td className="mono">{n.latency_ms.toFixed(1)} ms</td>
                    <td className="mono" style={{ color: n.packet_loss > 2 ? 'var(--yellow)' : 'var(--green)' }}>{n.packet_loss}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <h3>Active Sessions Gauge</h3>
          <Gauge value={summary?.activeSessions ?? 0} max={500} label="concurrent sessions"
            sub={`${summary?.nodes?.filter(n => n.status === 'online').length ?? 0}/4 nodes online`} />
          <div className="mt">
            <h3>Authentication Traffic · last 7 days</h3>
            <BarChart data={traffic.map(d => ({ label: d.day.slice(5), value: d.accepts }))} color="green" yFmt={(v) => v} labelKey="label" valueKey="value" height={140} />
          </div>
        </div>
      </div>
    </div>
  );
}
