import { useEffect, useState } from 'react';
import { api, fmtClock } from '../api/client.js';
import { Badge, statusTone, Table, Modal, Field, useToast, Spinner } from '../components/ui.jsx';

function AddNasWizard({ onDone, onClose }) {
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [form, setForm] = useState({
    name: '', ip: '', secret: '', type: 'switch', vendor: 'Cisco', location: '',
    protocols: ['PAP', 'CHAP', 'EAP-PEAP'], default_vlan: 100, description: '',
  });
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const toggleProto = (p) => setForm(f => ({
    ...f, protocols: f.protocols.includes(p) ? f.protocols.filter(x => x !== p) : [...f.protocols, p],
  }));

  const save = async () => {
    setBusy(true);
    try {
      await api('/nas', { method: 'POST', body: JSON.stringify(form) });
      toast('NAS client added to clients.conf', 'success');
      onDone();
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };

  const steps = ['Connection', 'Security', 'Protocols', 'VLAN'];

  return (
    <Modal title={`Add NAS Client — Step ${step} of 4: ${steps[step - 1]}`} onClose={onClose}
      footer={<>
        {step > 1 && <button className="btn" onClick={() => setStep(s => s - 1)}>Back</button>}
        {step < 4 && <button className="btn primary" disabled={step === 1 && (!form.name || !form.ip) || step === 2 && !form.secret} onClick={() => setStep(s => s + 1)}>Continue</button>}
        {step === 4 && <button className="btn primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : 'Save NAS Client'}</button>}
      </>}>
      <div className="row mb">
        {steps.map((s, i) => <Badge key={s} tone={i + 1 <= step ? 'blue' : 'gray'}>{i + 1}. {s}</Badge>)}
      </div>
      {step === 1 && (<>
        <Field label="Device Name"><input className="input" placeholder="e.g. Access Switch FL4" value={form.name} onChange={set('name')} /></Field>
        <div className="grid c2">
          <Field label="IP Address / Subnet"><input className="input mono" placeholder="10.0.10.13" value={form.ip} onChange={set('ip')} /></Field>
          <Field label="Device Type">
            <select className="input" value={form.type} onChange={set('type')}>
              <option value="switch">Switch</option><option value="ap">Access Point</option>
              <option value="vpn">VPN Concentrator</option><option value="firewall">Firewall</option><option value="other">Other</option>
            </select>
          </Field>
          <Field label="Vendor"><input className="input" placeholder="Cisco, Juniper, Aruba..." value={form.vendor} onChange={set('vendor')} /></Field>
          <Field label="Location"><input className="input" placeholder="e.g. Floor 4" value={form.location} onChange={set('location')} /></Field>
        </div>
        <Field label="Description"><input className="input" placeholder="Optional description" value={form.description} onChange={set('description')} /></Field>
      </>)}

      {step === 2 && (<>
        <Field label="Shared Secret" hint="Stored in clients.conf; must match the NAS's configured RADIUS secret.">
          <input className="input mono" type="text" value={form.secret} onChange={set('secret')} />
        </Field>
        <Field label="Verification" hint="Ping & auth test will be available after creation.">
          <div className="row muted">🔍 The console will verify connectivity with a mock Access-Request.</div>
        </Field>
      </>)}

      {step === 3 && (<>
        <div className="field"><label>Supported Protocols</label>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {['PAP', 'CHAP', 'MSCHAPv2', 'EAP-PEAP', 'EAP-TLS', 'EAP-TTLS'].map(p => (
              <button key={p} type="button" className={`btn sm ${form.protocols.includes(p) ? 'primary' : ''}`} onClick={() => toggleProto(p)}>{p}</button>
            ))}
          </div>
        </div>
      </>)}

      {step === 4 && (<>
        <Field label="Default VLAN ID"><input className="input mono" type="number" value={form.default_vlan} onChange={set('default_vlan')} /></Field>
        <div className="card mt" style={{ background: 'var(--bg-elev)' }}>
          <b>Summary</b>
          <div className="mt" style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 4, fontSize: 12.5 }}>
            <span className="faint">Name</span><span>{form.name}</span>
            <span className="faint">IP</span><span className="mono">{form.ip}</span>
            <span className="faint">Type</span><span>{form.type} · {form.vendor}</span>
            <span className="faint">Protocols</span><span>{form.protocols.join(', ')}</span>
            <span className="faint">VLAN</span><span className="mono">{form.default_vlan}</span>
          </div>
        </div>
      </>)}
    </Modal>
  );
}

function NasDetail({ nasId, onClose, onChanged }) {
  const [nas, setNas] = useState(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const toast = useToast();
  const load = () => api(`/nas/${nasId}`).then(setNas).catch(() => {});
  useEffect(() => { load(); }, [nasId]);

  const runTest = async () => {
    setTesting(true); setTestResult(null);
    try {
      const r = await api(`/nas/${nasId}/test`, { method: 'POST' });
      setTestResult(r);
      toast(`Connectivity test complete: ${r.auth.type} in ${r.auth.responseTimeMs}ms`, r.auth.type === 'Access-Accept' ? 'success' : 'warn');
      load(); onChanged();
    } catch (e) { toast(e.message, 'error'); }
    setTesting(false);
  };

  if (!nas) return <Modal title="Loading…" onClose={onClose}><Spinner /></Modal>;

  return (
    <Modal title={`${nas.name} — ${nas.ip}`} wide onClose={onClose}
      footer={<>
        <button className="btn danger" onClick={() => { api(`/nas/${nasId}`, { method: 'DELETE' }).then(() => { toast('NAS removed', 'success'); onChanged(); onClose(); }); }}>Remove</button>
        <button className="btn primary" disabled={testing} onClick={runTest}>{testing ? <Spinner /> : 'Ping & Auth Test'}</button>
        <button className="btn" onClick={onClose}>Close</button>
      </>}>
      <div className="grid c3 mb">
        <div className="card kpi"><h3>Status</h3><Badge tone={statusTone(nas.status)} dot>{nas.status}</Badge></div>
        <div className="card kpi"><h3>Latency</h3><div className="stat">{nas.latency_ms.toFixed(1)} ms</div></div>
        <div className="card kpi"><h3>Default VLAN</h3><div className="stat" style={{ fontSize: 20 }}>{nas.default_vlan}</div></div>
      </div>
      <div className="grid c2 mb">
        <div className="card">
          <h3>Configuration</h3>
          <div className="mono" style={{ fontSize: 12.5, background: 'var(--bg)', padding: 10, borderRadius: 6, whiteSpace: 'pre-wrap' }}>
{`client ${nas.name} {
    ipaddr = ${nas.ip}
    secret = ${'•'.repeat(Math.min(nas.secret.length, 10))}
    shortname = ${nas.name.toLowerCase().replace(/\s+/g, '-')}
    nastype = ${nas.type}
    require_message_authenticator = no
    coa_server = radius.coa
}`}
          </div>
        </div>
        <div className="card">
          <h3>Connectivity Test</h3>
          {testResult ? (
            <div>
              <div className="row"><span className="dot green" /><b>Ping</b><span className="mono">{testResult.ping.latencyMs} ms</span><span className="faint">loss {testResult.ping.packetLoss}%</span></div>
              <div className="row mt"><span className={`dot ${testResult.auth.type === 'Access-Accept' ? 'green' : 'red'}`} /><b>Auth</b><Badge tone={testResult.auth.type === 'Access-Accept' ? 'green' : 'red'}>{testResult.auth.type}</Badge><span className="mono">{testResult.auth.responseTimeMs} ms</span></div>
              <div className="muted mt" style={{ fontSize: 12 }}>Mock Access-Request sent as <span className="mono">switch-mgmt</span> to verify NAS responds correctly.</div>
            </div>
          ) : (
            <div className="muted" style={{ fontSize: 12.5 }}>Send a mock Access-Request to this NAS to verify it is communicating with the RADIUS server.</div>
          )}
        </div>
      </div>
      <div className="card">
        <h3>Active Sessions on this NAS ({nas.sessions?.length ?? 0})</h3>
        <Table columns={[
          { key: 'username', label: 'User', render: r => <b>{r.username}</b> },
          { key: 'ip_address', label: 'IP', render: r => <span className="mono">{r.ip_address}</span> },
          { key: 'acct_session_id', label: 'Session ID', render: r => <span className="mono faint">{r.acct_session_id}</span> },
          { key: 'started_at', label: 'Started', render: r => fmtClock(r.started_at) },
          { key: 'bytes', label: 'Traffic', render: r => <span className="mono">{Math.round((r.bytes_in + r.bytes_out) / 1024)} KB</span> },
        ]} rows={nas.sessions || []} empty="No active sessions" />
      </div>
    </Modal>
  );
}

function Topology() {
  const [data, setData] = useState(null);
  useEffect(() => { api('/nas/topology').then(setData).catch(() => {}); }, []);
  if (!data) return <div className="empty"><Spinner /></div>;
  const W = 900, H = 340;
  const nasPos = data.nas.map((n, i) => ({ ...n, x: 120 + 40 * i, y: 150 + Math.sin(i * 1.7) * 60 }));
  const nodePos = data.nodes.map((n, i) => ({ ...n, x: 700 + (i % 2) * 60, y: 90 + i * 60 }));
  const pos = (id) => nasPos.find(n => n.id === id) || nodePos.find(n => n.id === id);
  const linkColor = (l) => l.primary ? '#2fb55f' : '#3f8cff';
  return (
    <div className="table-wrap" style={{ padding: 8 }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
        {data.links.map((l, i) => {
          const a = pos(l.source), b = pos(l.target);
          if (!a || !b) return null;
          const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
          return <g key={i}>
            <line x1={a.x} y1={a.y} x2={midX} y2={midY} stroke={linkColor(l)} strokeWidth={l.primary ? 2 : 1.2} strokeOpacity="0.6" strokeDasharray={l.primary ? '' : '4 4'} />
            <line x1={midX} y1={midY} x2={b.x} y2={b.y} stroke={linkColor(l)} strokeWidth={l.primary ? 2 : 1.2} strokeOpacity="0.6" strokeDasharray={l.primary ? '' : '4 4'} />
          </g>;
        })}
        {nodePos.map(n => (
          <g key={n.id}>
            <rect x={n.x - 62} y={n.y - 20} width={124} height={40} rx={10} fill="#1a2432" stroke={n.status === 'online' ? '#2fb55f' : '#e5a50a'} strokeWidth="1.5" />
            <text x={n.x} y={n.y - 2} textAnchor="middle" fontSize="11.5" fontWeight="700" fill="#e7edf5">{n.name}</text>
            <text x={n.x} y={n.y + 12} textAnchor="middle" fontSize="9" fill="#8b98a9">RADIUS · {n.role}</text>
          </g>
        ))}
        {nasPos.map(n => (
          <g key={n.id}>
            <rect x={n.x - 56} y={n.y - 18} width={112} height={36} rx={9} fill="#0f141c" stroke={statusTone(n.status) === 'green' ? '#2fb55f' : '#e5484d'} strokeWidth="1.5" />
            <text x={n.x} y={n.y + 1} textAnchor="middle" fontSize="10.5" fontWeight="600" fill="#e7edf5">{n.name}</text>
            <text x={n.x} y={n.y + 12} textAnchor="middle" fontSize="8.5" fill="#5c6b7f">{n.type} · {n.vendor}</text>
          </g>
        ))}
        <text x={12} y={20} fontSize="11" fill="#5c6b7f">NAS devices → RADIUS cluster (HA). Solid = primary, dashed = standby failover.</text>
      </svg>
    </div>
  );
}

export default function NasPage() {
  const [nas, setNas] = useState([]);
  const [showWizard, setShowWizard] = useState(false);
  const [detail, setDetail] = useState(null);
  const [view, setView] = useState('list');

  const load = () => api('/nas').then(setNas).catch(() => {});
  useEffect(() => { load(); }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Clients (NAS)</h1>
          <div className="sub">Switches, access points, VPN concentrators and network devices</div>
        </div>
        <div className="actions">
          <div className="tabs" style={{ margin: 0 }}>
            <button className={`tab ${view === 'list' ? 'active' : ''}`} onClick={() => setView('list')}>List</button>
            <button className={`tab ${view === 'topology' ? 'active' : ''}`} onClick={() => setView('topology')}>Topology</button>
          </div>
          <button className="btn primary" onClick={() => setShowWizard(true)}>+ Add NAS</button>
        </div>
      </div>

      {view === 'list' ? (
        <Table
          onRowClick={(r) => setDetail(r.id)}
          columns={[
            { key: 'name', label: 'Device', render: r => <><b>{r.name}</b><div className="faint mono">{r.vendor} · {r.ip}</div></> },
            { key: 'type', label: 'Type', render: r => <span className="pill">{r.type}</span> },
            { key: 'location', label: 'Location', render: r => r.location || <span className="faint">—</span> },
            { key: 'protocols', label: 'Protocols', render: r => r.protocols.slice(0, 3).map(p => <Badge key={p} tone="gray" >{p}</Badge>) },
            { key: 'default_vlan', label: 'VLAN', render: r => <span className="mono">{r.default_vlan}</span> },
            { key: 'status', label: 'Status', render: r => <Badge tone={statusTone(r.status)} dot>{r.status}</Badge> },
            { key: 'latency_ms', label: 'Latency', render: r => <span className="mono">{r.latency_ms.toFixed(1)} ms</span> },
          ]}
          rows={nas} empty="No NAS clients configured" />
      ) : (
        <Topology />
      )}

      {showWizard && <AddNasWizard onClose={() => setShowWizard(false)} onDone={() => { setShowWizard(false); load(); }} />}
      {detail != null && <NasDetail nasId={detail} onClose={() => setDetail(null)} onChanged={load} />}
    </div>
  );
}
