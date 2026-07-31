import { useEffect, useState } from 'react';
import { api, fmtTime } from '../api/client.js';
import { Badge, statusTone, Table, Modal, Field, useToast, Toggle } from '../components/ui.jsx';

function NodesPanel() {
  const [nodes, setNodes] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const toast = useToast();
  const load = () => api('/system/nodes').then(setNodes).catch(() => {});
  useEffect(() => { load(); }, []);

  return (
    <div className="card">
      <div className="spread mb"><h3>Server Cluster</h3>
        <button className="btn sm" onClick={() => setShowAdd(true)}>+ Add Node</button></div>
      <Table columns={[
        { key: 'name', label: 'Node', render: r => <b>{r.name}</b> },
        { key: 'host', label: 'Host', render: r => <span className="mono">{r.host}</span> },
        { key: 'role', label: 'Role', render: r => <Badge tone={r.role === 'active' ? 'green' : 'blue'}>{r.role}</Badge> },
        { key: 'status', label: 'Status', render: r => <Badge tone={statusTone(r.status)} dot>{r.status}</Badge> },
        { key: 'load_pct', label: 'Load', render: r => <div className="row"><div className="bar-track" style={{ width: 60 }}><div className="bar-fill" style={{ width: `${r.load_pct}%`, background: r.load_pct > 70 ? 'var(--red)' : r.load_pct > 50 ? 'var(--yellow)' : 'var(--green)' }} /></div><span className="mono">{r.load_pct}%</span></div> },
        { key: 'memory_pct', label: 'Memory', render: r => <span className="mono">{r.memory_pct}%</span> },
        { key: 'instances', label: 'radiusd', render: r => <span className="mono">{r.radius_instances} procs</span> },
        { key: 'last_heartbeat', label: 'Heartbeat', render: r => <span className="mono faint">{fmtTime(r.last_heartbeat)}</span> },
      ]} rows={nodes} empty="No cluster nodes" />
      {showAdd && <NodeForm onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); }} />}
    </div>
  );
}

function NodeForm({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', host: '', role: 'active', status: 'online' });
  const toast = useToast();
  const save = async () => {
    try { await api('/system/nodes', { method: 'POST', body: JSON.stringify(form) }); toast('Node added', 'success'); onSaved(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return <Modal title="Add Cluster Node" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Add</button></>}>
    <Field label="Node Name"><input className="input" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
    <Field label="Host / IP"><input className="input mono" value={form.host} onChange={(e) => setForm(f => ({ ...f, host: e.target.value }))} /></Field>
    <Field label="Role"><select className="input" value={form.role} onChange={(e) => setForm(f => ({ ...f, role: e.target.value }))}><option>active</option><option>standby</option></select></Field>
  </Modal>;
}

function DbPanel() {
  const [dbs, setDbs] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const toast = useToast();
  const load = () => api('/system/db').then(setDbs).catch(() => {});
  useEffect(() => { load(); }, []);

  const toggle = async (d, status) => {
    await api(`/system/db/${d.id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    toast(`${d.name} marked ${status}`, 'success'); load();
  };

  return (
    <div className="card">
      <div className="spread mb"><h3>Database Connections</h3>
        <button className="btn sm" onClick={() => setShowAdd(true)}>+ Add Connection</button></div>
      <Table columns={[
        { key: 'name', label: 'Name', render: r => <b>{r.name}</b> },
        { key: 'db_type', label: 'Type', render: r => <Badge tone={r.db_type === 'postgresql' ? 'blue' : r.db_type === 'redis' ? 'red' : 'purple'}>{r.db_type}</Badge> },
        { key: 'host', label: 'Host', render: r => <span className="mono">{r.host}:{r.port}</span> },
        { key: 'database', label: 'DB', render: r => <span className="mono">{r.database}</span> },
        { key: 'latency_ms', label: 'Latency', render: r => <span className="mono">{r.latency_ms.toFixed(1)} ms</span> },
        { key: 'status', label: 'Status', render: r => <Badge tone={statusTone(r.status)} dot>{r.status}</Badge> },
        { key: 'toggle', label: '', render: r => <button className="btn sm" onClick={() => toggle(r, r.status === 'connected' ? 'degraded' : 'connected')}>Toggle</button> },
      ]} rows={dbs} empty="No DB connections" />
      {showAdd && <DbForm onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); }} />}
    </div>
  );
}

function DbForm({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', db_type: 'postgresql', host: '', port: 5432, database: 'radius', username: 'radius_user' });
  const toast = useToast();
  const save = async () => {
    try { await api('/system/db', { method: 'POST', body: JSON.stringify(form) }); toast('DB connection added', 'success'); onSaved(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return <Modal title="Add DB Connection" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Add</button></>}>
    <div className="grid c2">
      <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
      <Field label="Type"><select className="input" value={form.db_type} onChange={(e) => setForm(f => ({ ...f, db_type: e.target.value, port: e.target.value === 'redis' ? 6379 : e.target.value === 'mysql' ? 3306 : 5432 }))}>
        <option value="postgresql">PostgreSQL</option><option value="mysql">MySQL</option><option value="redis">Redis</option>
      </select></Field>
      <Field label="Host"><input className="input mono" value={form.host} onChange={(e) => setForm(f => ({ ...f, host: e.target.value }))} /></Field>
      <Field label="Port"><input className="input mono" type="number" value={form.port} onChange={(e) => setForm(f => ({ ...f, port: e.target.value }))} /></Field>
      <Field label="Database"><input className="input mono" value={form.database} onChange={(e) => setForm(f => ({ ...f, database: e.target.value }))} /></Field>
      <Field label="Username"><input className="input mono" value={form.username} onChange={(e) => setForm(f => ({ ...f, username: e.target.value }))} /></Field>
    </div>
  </Modal>;
}

function KeysPanel() {
  const [keys, setKeys] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const toast = useToast();
  const load = () => api('/system/keys').then(setKeys).catch(() => {});
  useEffect(() => { load(); }, []);

  const remove = async (k) => {
    if (!window.confirm(`Delete API key "${k.name}"? This will break integrations using it.`)) return;
    await api(`/system/keys/${k.id}`, { method: 'DELETE' });
    toast('Key revoked', 'warn'); load();
  };

  return (
    <div className="card">
      <div className="spread mb"><h3>API Keys</h3>
        <button className="btn sm" onClick={() => setShowAdd(true)}>+ Generate Key</button></div>
      <Table columns={[
        { key: 'name', label: 'Name', render: r => <b>{r.name}</b> },
        { key: 'key', label: 'Key', render: r => <span className="mono">{r.key}</span> },
        { key: 'role', label: 'Role', render: r => <Badge tone={r.role === 'write' ? 'yellow' : 'blue'}>{r.role}</Badge> },
        { key: 'last_used_at', label: 'Last Used', render: r => r.last_used_at ? fmtTime(r.last_used_at) : <span className="faint">never</span> },
        { key: 'actions', label: '', render: r => <button className="btn sm danger" onClick={() => remove(r)}>Revoke</button> },
      ]} rows={keys} empty="No API keys" />
      {showAdd && <KeyForm onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); }} />}
    </div>
  );
}

function KeyForm({ onClose, onSaved }) {
  const [form, setForm] = useState({ name: '', role: 'readonly' });
  const [created, setCreated] = useState(null);
  const toast = useToast();
  const save = async () => {
    try {
      const r = await api('/system/keys', { method: 'POST', body: JSON.stringify(form) });
      setCreated(r); toast('API key generated — copy it now', 'success');
    } catch (e) { toast(e.message, 'error'); }
  };
  return <Modal title="Generate API Key" onClose={onClose} footer={created ? <button className="btn primary" onClick={onSaved}>Done</button> : <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Generate</button></>}>
    {!created ? (<>
      <Field label="Key Name"><input className="input" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
      <Field label="Role"><select className="input" value={form.role} onChange={(e) => setForm(f => ({ ...f, role: e.target.value }))}><option value="readonly">readonly</option><option value="write">write</option></select></Field>
    </>) : (
      <div className="card" style={{ background: 'var(--green-bg)' }}>
        <b style={{ color: 'var(--green)' }}>✓ Key generated</b>
        <div className="mono mt" style={{ fontSize: 14, userSelect: 'all', background: 'var(--bg)', padding: 10, borderRadius: 6 }}>{created.key}</div>
        <div className="faint mt" style={{ fontSize: 12 }}>Copy this key now — it will not be shown again.</div>
      </div>
    )}
  </Modal>;
}

function RbacPanel() {
  const [roles, setRoles] = useState([]);
  const [activity, setActivity] = useState([]);
  useEffect(() => { api('/system/roles').then(setRoles).catch(() => {}); api('/system/activity').then(setActivity).catch(() => {}); }, []);
  return (
    <div className="grid c2">
      <div className="card">
        <h3>Roles (RBAC)</h3>
        {roles.map(r => (
          <div key={r.id} className="card mb" style={{ background: 'var(--bg-elev)', padding: 12 }}>
            <div className="spread"><b>{r.name}</b><Badge tone="blue">{r.members} members</Badge></div>
            <div className="faint" style={{ fontSize: 12, margin: '4px 0' }}>{r.description}</div>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {r.permissions.map(p => <Badge key={p} tone={p === 'system' ? 'red' : p === 'config' ? 'yellow' : p === 'write' ? 'green' : 'gray'}>{p}</Badge>)}
            </div>
          </div>
        ))}
      </div>
      <div className="card">
        <h3>Audit Activity</h3>
        <div className="timeline" style={{ maxHeight: 500, overflowY: 'auto' }}>
          {activity.map((a, i) => (
            <div key={i} className="tl-item">
              <div className="row"><Badge tone="gray">{a.action}</Badge><span className="muted" style={{ fontSize: 12 }}>{a.target}</span></div>
              <div style={{ fontSize: 12.5 }}>{a.detail}</div>
              <div className="tl-time">{fmtTime(a.ts)} · <span style={{ color: 'var(--blue)' }}>{a.actor}</span></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TelemetryPanel() {
  const [metrics, setMetrics] = useState('…');
  const [scrapedAt, setScrapedAt] = useState(null);
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  const load = async () => {
    const t = await api('/metrics');
    setMetrics(t);
    setScrapedAt(new Date());
  };
  useEffect(() => { load(); }, []);
  return (
    <div className="card">
      <div className="spread mb"><h3>Telemetry & Integrations</h3><Badge tone="green" dot>Prometheus</Badge></div>
      <p className="muted" style={{ fontSize: 13, margin: '0 0 12px' }}>FreeRADIUS counters exposed in Prometheus text format — scrape with Prometheus, Telegraf or Grafana Alloy (status-server simulation).</p>
      <Field label="Scrape endpoint">
        <div className="row">
          <input className="input mono flex1" readOnly value={`${location.origin}/metrics`} onFocus={(e) => e.target.select()} />
          <button className="btn sm" onClick={async () => {
            try { await navigator.clipboard.writeText(`${location.origin}/metrics`); setCopied(true); setTimeout(() => setCopied(false), 1200); }
            catch { toast('Clipboard unavailable — copy the URL manually', 'warn'); }
          }}>{copied ? '✓ Copied' : 'Copy'}</button>
        </div>
      </Field>
      <div className="row mb">
        <button className="btn sm" onClick={load}>⟳ Refresh preview</button>
        <span className="faint" style={{ fontSize: 12 }}>{scrapedAt ? `last scraped ${fmtTime(scrapedAt.toISOString())}` : ''}</span>
      </div>
      <pre className="log-console" style={{ maxHeight: 340 }}>{metrics}</pre>
    </div>
  );
}

export default function SettingsPage() {
  const [tab, setTab] = useState('nodes');
  return (
    <div>
      <div className="page-head">
        <div><h1>System Settings</h1><div className="sub">Server clusters, database connections, API keys and RBAC</div></div>
      </div>
      <div className="tabs">
        <button className={`tab ${tab === 'nodes' ? 'active' : ''}`} onClick={() => setTab('nodes')}>Cluster</button>
        <button className={`tab ${tab === 'db' ? 'active' : ''}`} onClick={() => setTab('db')}>Databases</button>
        <button className={`tab ${tab === 'keys' ? 'active' : ''}`} onClick={() => setTab('keys')}>API Keys</button>
        <button className={`tab ${tab === 'rbac' ? 'active' : ''}`} onClick={() => setTab('rbac')}>RBAC & Audit</button>
        <button className={`tab ${tab === 'telemetry' ? 'active' : ''}`} onClick={() => setTab('telemetry')}>Telemetry</button>
      </div>
      {tab === 'nodes' && <NodesPanel />}
      {tab === 'db' && <DbPanel />}
      {tab === 'keys' && <KeysPanel />}
      {tab === 'rbac' && <RbacPanel />}
      {tab === 'telemetry' && <TelemetryPanel />}
    </div>
  );
}
