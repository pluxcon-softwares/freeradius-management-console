import { useEffect, useState } from 'react';
import { api, daysLeft, fmtTime } from '../api/client.js';
import { Badge, statusTone, Table, Modal, Field, useToast, Toggle } from '../components/ui.jsx';

function LifecycleBar({ issued, expires, status }) {
  const total = new Date(expires) - new Date(issued);
  const left = Math.max(new Date(expires) - Date.now(), 0);
  const pct = Math.min(Math.max(left / total, 0), 1);
  const tone = status === 'expired' ? 'red' : status === 'revoked' ? 'red' : pct < 0.1 ? 'red' : pct < 0.25 ? 'yellow' : 'green';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%' }}>
      <span className="mono faint" style={{ fontSize: 11, width: 80 }}>{new Date(issued).toLocaleDateString()}</span>
      <div className="bar-track flex1"><div className="bar-fill" style={{ width: `${pct * 100}%`, background: `var(--${tone})` }} /></div>
      <span className="mono" style={{ fontSize: 11, color: `var(--${tone})`, width: 110, textAlign: 'right' }}>{status === 'expired' ? 'expired' : status === 'revoked' ? 'revoked' : `${daysLeft(expires)}d left`}</span>
    </div>
  );
}

function UserCertModal({ onClose, onSaved }) {
  const [form, setForm] = useState({ cn: '', owner: '', password: '', format: 'p12' });
  const [result, setResult] = useState(null);
  const toast = useToast();
  const gen = async () => {
    try {
      const r = await api('/certificates/generate-client', { method: 'POST', body: JSON.stringify(form) });
      setResult(r);
      toast('Client certificate generated', 'success');
      onSaved();
    } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <Modal title="Generate 802.1X User Certificate (EAP-TLS)" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Close</button>{!result && <button className="btn primary" disabled={!form.cn} onClick={gen}>Generate</button>}</>}>
      {!result ? (<>
        <div className="grid c2">
          <Field label="Common Name (CN)" hint="Usually the username"><input className="input mono" value={form.cn} onChange={(e) => setForm(f => ({ ...f, cn: e.target.value }))} /></Field>
          <Field label="Owner"><input className="input" value={form.owner} onChange={(e) => setForm(f => ({ ...f, owner: e.target.value }))} /></Field>
          <Field label="Format">
            <select className="input" value={form.format} onChange={(e) => setForm(f => ({ ...f, format: e.target.value }))}>
              <option value="p12">PKCS#12 (.p12)</option><option value="pem">PEM bundle (.pem)</option>
            </select>
          </Field>
          <Field label="Bundle Password"><input className="input mono" value={form.password} onChange={(e) => setForm(f => ({ ...f, password: e.target.value }))} /></Field>
        </div>
        <div className="card" style={{ background: 'var(--bg-elev)', fontSize: 12.5 }}>
          <b>Key Usage:</b> Digital Signature, Key Encipherment<br />
          <b>Issuer:</b> CN=ACME Root CA · <b>Validity:</b> 365 days<br />
          <span className="faint">Signed by the console CA. Chain includes the ACME Root CA for 802.1X EAP-TLS.</span>
        </div>
      </>) : (
        <div className="card" style={{ background: 'var(--green-bg)' }}>
          <b style={{ color: 'var(--green)' }}>✓ Certificate issued</b>
          <div className="mt" style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 4, fontSize: 12.5 }}>
            <span className="faint">Filename</span><span className="mono">{result.filename}</span>
            <span className="faint">Format</span><span>{result.format.toUpperCase()}</span>
            <span className="faint">Password</span><span className="mono">{result.password || '(none)'}</span>
            <span className="faint">Serial</span><span className="mono">{result.id ? 'see certificate list' : ''}</span>
          </div>
          <div className="muted mt" style={{ fontSize: 12 }}>Import this bundle into the device's profile for EAP-TLS authentication. (Download simulated in demo mode.)</div>
        </div>
      )}
    </Modal>
  );
}

export default function CertificatesPage() {
  const [certs, setCerts] = useState([]);
  const [caInfo, setCaInfo] = useState(null);
  const [filter, setFilter] = useState('');
  const [showGen, setShowGen] = useState(false);
  const toast = useToast();
  const load = () => {
    api(`/certificates${filter ? `?type=${filter}` : ''}`).then(setCerts).catch(() => {});
    api('/certificates/ca').then(setCaInfo).catch(() => {});
  };
  useEffect(() => { load(); }, [filter]);

  const setAutoRenew = async (c, v) => {
    await api(`/certificates/${c.id}`, { method: 'PUT', body: JSON.stringify({ auto_renew: v }) });
    toast(v ? `Auto-renewal enabled for ${c.cn}` : `Auto-renewal disabled for ${c.cn}`, 'success');
    load();
  };
  const revoke = async (c) => {
    if (!window.confirm(`Revoke certificate ${c.serial}? It will be added to the CRL.`)) return;
    await api(`/certificates/${c.id}/revoke`, { method: 'POST' });
    toast(`Cert ${c.serial} revoked`, 'warn');
    load();
  };

  const expiring = certs.filter(c => c.status === 'valid' && daysLeft(c.expires_at) < 45);

  return (
    <div>
      <div className="page-head">
        <div><h1>Certificates (PKI)</h1><div className="sub">CA, server certs, client certs and CRLs</div></div>
        <div className="actions">
          <button className="btn primary" onClick={() => setShowGen(true)}>+ Generate User Cert</button>
        </div>
      </div>

      {caInfo?.ca && (
        <div className="card mb">
          <div className="spread mb">
            <div><h3>Certificate Authority</h3><b>{caInfo.ca.cn}</b> <span className="mono faint" style={{ marginLeft: 8 }}>{caInfo.ca.serial}</span></div>
            <div className="row">
              <Badge tone={statusTone(caInfo.ca.status)} dot>{caInfo.ca.status}</Badge>
              <Badge tone={caInfo.expiring > 0 ? 'yellow' : 'green'}>{caInfo.expiring} expiring in 30d</Badge>
            </div>
          </div>
          <LifecycleBar issued={caInfo.ca.issued_at} expires={caInfo.ca.expires_at} status={caInfo.ca.status} />
          <div className="row mt" style={{ flexWrap: 'wrap', gap: 8 }}>
            <Badge tone="blue">{caInfo.server} server certs</Badge>
            <Badge tone="purple">{caInfo.clients} client certs</Badge>
            <Badge tone={caInfo.expired > 0 ? 'red' : 'gray'}>{caInfo.expired} expired</Badge>
            <div className="row" style={{ marginLeft: 'auto' }}><span className="muted" style={{ fontSize: 12 }}>Auto-renew CA</span><Toggle on={!!caInfo.ca.auto_renew} onChange={async (v) => { await api(`/certificates/${caInfo.ca.id}`, { method: 'PUT', body: JSON.stringify({ auto_renew: v }) }); load(); }} /></div>
          </div>
        </div>
      )}

      {expiring.length > 0 && (
        <div className="card mb" style={{ background: 'var(--yellow-bg)', borderColor: 'rgba(229,165,10,0.4)' }}>
          <div className="spread">
            <b style={{ color: 'var(--yellow)' }}>⚠ {expiring.length} certificate{expiring.length > 1 ? 's' : ''} expiring within 45 days</b>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {expiring.slice(0, 4).map(c => <Badge key={c.id} tone="yellow">{c.cn} · {daysLeft(c.expires_at)}d</Badge>)}
            </div>
          </div>
        </div>
      )}

      <div className="row mb">
        <div className="tabs" style={{ margin: 0 }}>
          <button className={`tab ${filter === '' ? 'active' : ''}`} onClick={() => setFilter('')}>All</button>
          <button className={`tab ${filter === 'server' ? 'active' : ''}`} onClick={() => setFilter('server')}>Server</button>
          <button className={`tab ${filter === 'client' ? 'active' : ''}`} onClick={() => setFilter('client')}>Client</button>
          <button className={`tab ${filter === 'ca' ? 'active' : ''}`} onClick={() => setFilter('ca')}>CA</button>
        </div>
      </div>

      <Table columns={[
        { key: 'cert_type', label: 'Type', render: r => <Badge tone={r.cert_type === 'ca' ? 'purple' : r.cert_type === 'server' ? 'blue' : 'gray'}>{r.cert_type}</Badge> },
        { key: 'cn', label: 'Common Name', render: r => <><b>{r.cn}</b><div className="mono faint" style={{ fontSize: 11 }}>{r.serial}</div></> },
        { key: 'owner', label: 'Owner', render: r => r.owner || <span className="faint">—</span> },
        { key: 'lifecycle', label: 'Lifecycle', render: r => <div style={{ minWidth: 240 }}><LifecycleBar issued={r.issued_at} expires={r.expires_at} status={r.status} /></div> },
        { key: 'status', label: 'Status', render: r => <Badge tone={statusTone(r.status)} dot>{r.status}</Badge> },
        { key: 'auto_renew', label: 'Auto-Renew', render: r => <Toggle on={!!r.auto_renew} disabled={r.status !== 'valid'} onChange={(v) => setAutoRenew(r, v)} /> },
        { key: 'actions', label: '', render: r => r.status === 'valid' && r.cert_type !== 'ca' ? <button className="btn sm danger" onClick={() => revoke(r)}>Revoke</button> : null },
      ]} rows={certs} empty="No certificates" />

      {showGen && <UserCertModal onClose={() => setShowGen(false)} onSaved={load} />}
    </div>
  );
}
