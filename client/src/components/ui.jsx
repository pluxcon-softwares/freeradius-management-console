import { createContext, useCallback, useContext, useState } from 'react';
import { api } from '../api/client.js';

export function Badge({ tone = 'gray', children, dot = false }) {
  return <span className={`badge ${tone}`}>{dot && <span className="dot" style={{ background: 'currentColor' }} />}{children}</span>;
}

export const statusTone = (s) => {
  const map = {
    online: 'green', healthy: 'green', active: 'green', running: 'green', connected: 'green', valid: 'green', accept: 'green',
    degraded: 'yellow', expiring: 'yellow', suspended: 'yellow', challenge: 'yellow', restarting: 'yellow', 'Access-Challenge': 'yellow',
    offline: 'gray', ended: 'gray', readonly: 'gray', unknown: 'gray',
    disabled: 'gray', revoked: 'red', expired: 'red', reject: 'red', 'Access-Reject': 'red', down: 'red', stopped: 'red', critical: 'red',
  };
  return map[s] || 'blue';
};

const ToastCtx = createContext(() => {});
export function useToast() { return useContext(ToastCtx); }

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, type = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts(t => [...t, { id, message, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">
        {toasts.map(t => <div key={t.id} className={`toast ${t.type}`}>{t.message}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

export function Modal({ title, onClose, children, footer, wide }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`}>
        <div className="m-head">
          <h2>{title}</h2>
          <button className="m-close" onClick={onClose}>×</button>
        </div>
        <div className="m-body">{children}</div>
        {footer && <div className="m-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Toggle({ on, onChange, disabled }) {
  return <div className={`switch ${on ? 'on' : ''}`} onClick={() => !disabled && onChange(!on)} role="switch" aria-checked={on} />;
}

export function Spinner() {
  return <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ animation: 'spin 0.8s linear infinite' }}>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  </span>;
}

export function Field({ label, hint, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Table({ columns, rows, onRowClick, empty }) {
  if (!rows || rows.length === 0) return <div className="empty">{empty || 'No data'}</div>;
  return (
    <div className="table-wrap">
      <table className="tbl">
        <thead><tr>{columns.map(c => <th key={c.key} style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.__key || i} onClick={() => onRowClick && onRowClick(r)} style={onRowClick ? { cursor: 'pointer' } : undefined}>
              {columns.map(c => <td key={c.key}>{c.render ? c.render(r) : r[c.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export async function confirmDialog(message, title = 'Confirm') {
  return window.confirm(`${title} — ${message}`);
}

export { api };
