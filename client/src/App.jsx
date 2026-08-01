import { useEffect, useMemo, useState } from 'react';
import { BrowserRouter, NavLink, Route, Routes, useNavigate, Navigate } from 'react-router-dom';
import { api, useWebSocket } from './api/client.js';
import { ToastProvider, Modal, Badge, statusTone } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import NasPage from './pages/NasPage.jsx';
import UsersPage from './pages/UsersPage.jsx';
import PoliciesPage from './pages/PoliciesPage.jsx';
import CertificatesPage from './pages/CertificatesPage.jsx';
import TroubleshooterPage from './pages/TroubleshooterPage.jsx';
import AccountingPage from './pages/AccountingPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';

const NAV = [
  { section: 'Monitor' },
  { to: '/', label: 'Dashboard', icon: '◧', end: true },
  { to: '/troubleshooter', label: 'Troubleshooter', icon: '◉', end: false },
  { to: '/accounting', label: 'Accounting', icon: '◫', end: false },
  { section: 'Manage' },
  { to: '/nas', label: 'Clients (NAS)', icon: '▤', end: false },
  { to: '/users', label: 'Identity & Access', icon: '☺', end: false },
  { to: '/policies', label: 'Policies & Routing', icon: '⛁', end: false },
  { to: '/certificates', label: 'Certificates (PKI)', icon: '⚿', end: false },
  { section: 'System' },
  { to: '/settings', label: 'System Settings', icon: '⚙', end: false },
];

function useLiveService() {
  const [service, setService] = useState({ status: 'running', pid: null, mode: null });
  useWebSocket((msg) => {
    if (msg.type === 'hello') setService({ status: msg.service, pid: msg.pid, mode: msg.mode });
    if (msg.type === 'service') setService((s) => ({ ...s, ...msg.state }));
    if (msg.type === 'stats') setService((s) => ({ ...s, ...(msg.stats?.service ? { status: msg.stats.service } : {}) }));
  });
  return service;
}

function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const navigate = useNavigate();
  useEffect(() => {
    const h = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(o => !o); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => {
    if (!open) { setQ(''); setResults(null); return; }
    const t = setTimeout(async () => {
      if (!q.trim()) return setResults({ users: [], sessions: [], nas: [] });
      const r = await api(`/search?q=${encodeURIComponent(q)}`).catch(() => null);
      if (r) setResults(r);
    }, 250);
    return () => clearTimeout(t);
  }, [q, open]);

  const go = (path) => { setOpen(false); navigate(path); };

  return (
    <>
      <button className="search-btn" onClick={() => setOpen(true)}>
        <span>🔍</span> Search users, MACs, sessions... <kbd>Ctrl K</kbd>
      </button>
      {open && (
        <Modal title="Global Search" onClose={() => setOpen(false)}>
          <input autoFocus className="input" placeholder="Username, MAC address, NAS IP, session ID..."
            value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} />
          <div className="search-results">
            <div className="search-group">
              <h4>Users ({results?.users?.length || 0})</h4>
              {results?.users?.map(u => (
                <div key={u.id} className="sr-item" onClick={() => go(`/users/${u.id}`)}>
                  <Badge tone={statusTone(u.status)} dot>{u.status}</Badge>
                  <b>{u.username}</b><span className="faint">{u.full_name}</span>
                  <span className="mono faint" style={{ marginLeft: 'auto' }}>{u.mac_address}</span>
                </div>
              ))}
            </div>
            <div className="search-group">
              <h4>Sessions ({results?.sessions?.length || 0})</h4>
              {results?.sessions?.map(s => (
                <div key={s.acct_session_id} className="sr-item" onClick={() => go('/accounting')}>
                  <Badge tone={statusTone(s.status)} dot>{s.status}</Badge>
                  <b>{s.username}</b><span className="mono faint">{s.ip_address}</span>
                  <span className="mono faint" style={{ marginLeft: 'auto' }}>{s.acct_session_id}</span>
                </div>
              ))}
            </div>
            <div className="search-group">
              <h4>NAS Devices ({results?.nas?.length || 0})</h4>
              {results?.nas?.map(n => (
                <div key={n.id} className="sr-item" onClick={() => go('/nas')}>
                  <Badge tone={statusTone(n.status)} dot>{n.status}</Badge>
                  <b>{n.name}</b><span className="mono faint" style={{ marginLeft: 'auto' }}>{n.ip}</span>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

function Layout() {
  const [health, setHealth] = useState({ health: 'healthy', activeSessions: 0 });
  const navigate = useNavigate();
  const service = useLiveService();
  useEffect(() => {
    api('/dashboard/summary').then(setHealth).catch(() => {});
  }, []);
  useWebSocket((msg) => { if (msg.type === 'stats') setHealth(h => ({ ...h, activeSessions: msg.stats.activeSessions })); });

  const tone = service.status === 'running' ? 'green' : service.status === 'restarting' ? 'yellow' : 'red';
  const statusLabel = service.status === 'running' ? `Running${service.pid ? ` · pid ${service.pid}` : ''}` : service.status;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-logo">R</div>
          <div className="brand-name">RADIUS Console<small>FreeRADIUS</small></div>
        </div>
        <nav className="side-nav">
          {NAV.map((n, i) => n.section
            ? <div key={i} className="nav-section">{n.section}</div>
            : <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <span className="ico">{n.icon}</span>{n.label}
              </NavLink>)}
        </nav>
        <div className="footer">
          <span className={`dot ${service.status === 'running' ? 'green' : 'yellow'}`} />
          <span>{service.status === 'running' ? 'Service online' : 'Restarting…'}</span>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <GlobalSearch />
          <span className="spacer" />
          <div className="status-pill"><span className={`dot ${tone}`} />{statusLabel}{service.mode === 'real' && <span className="pill" style={{ marginLeft: 6, color: 'var(--cyan)', borderColor: 'var(--cyan)' }}>LIVE</span>}</div>
          <div className="status-pill"><span className="dot blue" />{health.activeSessions ?? 0} sessions</div>
          <button className="tb-btn" onClick={() => {
            api('/service/restart', { method: 'POST' }).catch(() => {});
          }}>⟳ Restart Service</button>
          <a className="tb-btn" href="/api/troubleshooter/logs?format=csv&limit=1000" title="Export parsed logs as CSV">⬇ Export Logs</a>
          <button className="tb-btn primary" onClick={() => navigate('/troubleshooter?simulate=1')}>⚡ Test Authentication</button>
        </header>
        <main className="content">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/nas" element={<NasPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/users/:id" element={<UsersPage />} />
            <Route path="/policies" element={<PoliciesPage />} />
            <Route path="/certificates" element={<CertificatesPage />} />
            <Route path="/troubleshooter" element={<TroubleshooterPage />} />
            <Route path="/accounting" element={<AccountingPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Layout />
      </BrowserRouter>
    </ToastProvider>
  );
}
