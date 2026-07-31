import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { Badge, Modal, Field, useToast, Toggle, Table, statusTone } from '../components/ui.jsx';

function FlowRule({ rule, groups, onChange, onRemove }) {
  const [open, setOpen] = useState(false);
  const tone = rule.then?.action === 'reject' ? 'red' : rule.then?.action === 'return' ? 'green' : 'blue';
  return (
    <div style={{ position: 'relative', paddingLeft: 28 }}>
      <div className={`flow-node ${open ? '' : ''}`} onClick={() => setOpen(o => !o)}>
        <span style={{ position: 'absolute', left: -16, top: 12, color: 'var(--text-faint)' }}>◯</span>
        <div className="flex1">
          <span className="muted">IF</span> <b className="mono" style={{ fontSize: 12 }}>{rule.when?.field || 'any'}</b>
          <span className="muted"> {rule.when?.op} </span><b className="mono">{rule.when?.value}</b>
        </div>
        <span style={{ color: 'var(--text-faint)' }}>THEN</span>
        <Badge tone={tone}>{rule.then?.action} {rule.then?.value}</Badge>
      </div>
      {open && (
        <div className="card mt" style={{ background: 'var(--bg-elev)', marginLeft: 12 }}>
          <div className="grid c3">
            <Field label="Field"><select className="input" value={rule.when?.field || ''} onChange={(e) => onChange({ ...rule, when: { ...rule.when, field: e.target.value } })}>
              <option value="nas_ip">NAS IP</option><option value="user_group">User Group</option><option value="username">Username</option><option value="mac">MAC Address</option><option value="nas_port_type">NAS Port Type</option>
            </select></Field>
            <Field label="Operator"><select className="input" value={rule.when?.op || ''} onChange={(e) => onChange({ ...rule, when: { ...rule.when, op: e.target.value } })}>
              <option value="equals">equals</option><option value="in">in subnet</option><option value="matches">matches regex</option>
            </select></Field>
            <Field label="Value">{rule.when?.field === 'user_group' ? (
              <select className="input" value={rule.when?.value || ''} onChange={(e) => onChange({ ...rule, when: { ...rule.when, value: e.target.value } })}>
                {groups.map(g => <option key={g.id} value={g.name}>{g.name}</option>)}
              </select>
            ) : <input className="input mono" value={rule.when?.value || ''} onChange={(e) => onChange({ ...rule, when: { ...rule.when, value: e.target.value } })} />}</Field>
          </div>
          <div className="grid c3">
            <Field label="Action"><select className="input" value={rule.then?.action || ''} onChange={(e) => onChange({ ...rule, then: { ...rule.then, action: e.target.value } })}>
              <option value="assign_vlan">assign VLAN</option><option value="set_filter">set Filter-Id</option><option value="reject">reject</option><option value="return">accept & return</option>
            </select></Field>
            <Field label="Action Value"><input className="input mono" value={rule.then?.value || ''} onChange={(e) => onChange({ ...rule, then: { ...rule.then, value: e.target.value } })} /></Field>
            <Field label="Enabled"><div className="row"><Toggle on={rule.enabled !== false} onChange={(v) => onChange({ ...rule, enabled: v })} /><span className="muted">{rule.enabled === false ? 'Disabled' : 'Active'}</span></div></Field>
          </div>
          <button className="btn sm danger" onClick={() => onRemove(rule.id)}>Delete rule</button>
        </div>
      )}
      <div className="flow-arrow">↓</div>
    </div>
  );
}

const UNLANG_SUGGESTIONS = [
  'if (', 'elsif (', 'else {', 'update reply {', 'update request {', 'update control {', 'update config {',
  'policy ', 'return', 'reject', 'noop', 'Tunnel-Type', 'Tunnel-Medium-Type', 'Tunnel-Private-Group-Id',
  'Filter-Id', 'User-Name', 'NAS-Port-Type', 'Message-Authenticator',
];

function PolicyEditor({ policy, onClose, onSaved }) {
  const [form, setForm] = useState(policy ? {
    ...policy, rules: policy.rules || [], mode: policy.mode || 'basic',
  } : { name: '', description: '', mode: 'basic', rules: [], code: '# policy code' });
  const [groups, setGroups] = useState([]);
  const [dryRun, setDryRun] = useState(null);
  const [dryForm, setDryForm] = useState({ username: 'jdoe', group: 'Guests', nas_ip: '10.0.20.5' });
  const [validation, setValidation] = useState(null);
  const [ac, setAc] = useState(null);
  const codeRef = useRef(null);
  const preRef = useRef(null);
  const toast = useToast();

  useEffect(() => { api('/groups').then(setGroups).catch(() => {}); }, []);

  useEffect(() => {
    if (form.mode !== 'advanced' || !form.code) return;
    const t = setTimeout(async () => {
      const r = await api('/policies/validate', { method: 'POST', body: JSON.stringify({ code: form.code }) }).catch(() => null);
      if (r) setValidation(r);
    }, 350);
    return () => clearTimeout(t);
  }, [form.code, form.mode]);

  const onCodeChange = (e) => {
    const v = e.target.value;
    setForm(f => ({ ...f, code: v }));
    const caret = e.target.selectionStart ?? v.length;
    const start = v.lastIndexOf(' ', caret - 1) + 1;
    const word = v.slice(start, caret);
    if (word.trim().length >= 2) {
      const list = UNLANG_SUGGESTIONS.filter(s => s.toLowerCase().startsWith(word.toLowerCase()));
      setAc(list.length ? { start, end: caret, list } : null);
    } else setAc(null);
  };

  const insertAc = (s) => {
    if (!ac) return;
    const v = form.code;
    const inserted = s + (/\s$/.test(s) ? '' : ' ');
    setForm(f => ({ ...f, code: v.slice(0, ac.start) + inserted + v.slice(ac.end) }));
    requestAnimationFrame(() => {
      const el = codeRef.current;
      if (el) { const pos = ac.start + inserted.length; el.focus(); el.setSelectionRange(pos, pos); }
    });
    setAc(null);
  };

  const onCodeKey = (e) => {
    if (ac && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); insertAc(ac.list[0]); }
    if (ac && e.key === 'Escape') setAc(null);
  };

  const updateRule = (i, rule) => {
    const rules = [...form.rules];
    rules[i] = rule;
    setForm(f => ({ ...f, rules }));
  };
  const addRule = () => setForm(f => ({ ...f, rules: [...f.rules, { id: 'r' + Date.now(), when: { field: 'user_group', op: 'equals', value: groups[0]?.name || 'Guests' }, then: { action: 'assign_vlan', value: 20 }, enabled: true }] }));
  const removeRule = (id) => setForm(f => ({ ...f, rules: f.rules.filter(r => r.id !== id) }));

  const save = async () => {
    try {
      if (policy) await api(`/policies/${policy.id}`, { method: 'PUT', body: JSON.stringify(form) });
      else await api('/policies', { method: 'POST', body: JSON.stringify(form) });
      toast('Policy saved (config not yet reloaded — press Save & Reload to apply)', 'success');
      onSaved();
    } catch (e) { toast(e.message, 'error'); }
  };

  const runDry = async () => {
    const r = await api(`/policies/${policy?.id ?? 0}/dry-run`, { method: 'POST', body: JSON.stringify(dryForm) }).catch(() => null);
    setDryRun(r);
  };

  const validate = async () => {
    const r = await api('/policies/validate', { method: 'POST', body: JSON.stringify({ code: form.code }) });
    setValidation(r);
    if (r.valid) toast('unlang syntax OK', 'success'); else toast(`${r.errors.length} syntax errors found`, 'error');
  };

  const highlight = (code) => {
    const esc = code.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return esc
      .replace(/(if|else|elsif|policy|update|ok|return|reject|noop) /g, '<span style="color:#c678dd">$1</span> ')
      .replace(/((?:[a-zA-Z0-9-]+\s*=\s*|\(|\{|\}))(?=")/g, '$1')
      .replace(/("[^"]*")/g, '<span style="color:#98c379">$1</span>')
      .replace(/(#[^\n]*)/g, '<span style="color:#5c6b7f">$1</span>')
      .replace(/\b(update|reply|request|control|Tunnel-Type|Tunnel-Medium-Type|Tunnel-Private-Group-Id|Filter-Id|User-Name|NAS-Port-Type|Ethernet|service-type|&)\b/g, '<span style="color:#e5c07b">$1</span>');
  };

  return (
    <Modal title={policy ? `Edit Policy — ${policy.name}` : 'New Policy'} wide onClose={onClose}
      footer={<>
        {form.mode === 'advanced' && <button className="btn" onClick={validate}>Validate</button>}
        {policy && <button className="btn" onClick={runDry}>Dry Run</button>}
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={save}>{policy ? 'Save' : 'Create'}</button>
      </>}>
      <div className="grid c2">
        <Field label="Policy Name"><input className="input" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
        <Field label="Mode">
          <div className="row">
            <button className={`btn sm ${form.mode === 'basic' ? 'primary' : ''}`} onClick={() => setForm(f => ({ ...f, mode: 'basic' }))}>Basic (visual)</button>
            <button className={`btn sm ${form.mode === 'advanced' ? 'primary' : ''}`} onClick={() => setForm(f => ({ ...f, mode: 'advanced' }))}>Advanced (unlang)</button>
          </div>
        </Field>
      </div>
      <Field label="Description"><input className="input" value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} /></Field>
      <div className="row"><span className="muted" style={{ fontSize: 12.5 }}>Enabled</span><Toggle on={form.enabled !== false} onChange={(v) => setForm(f => ({ ...f, enabled: v }))} /></div>

      {form.mode === 'basic' ? (
        <div className="card mt">
          <div className="spread mb">
            <h3>Visual Rules</h3>
            <button className="btn sm" onClick={addRule}>+ Add Rule</button>
          </div>
          {form.rules.length === 0 && <div className="empty">No rules — click "Add Rule" to build your first IF/THEN flow</div>}
          {form.rules.map((r, i) => <FlowRule key={r.id} rule={r} groups={groups} onChange={(nr) => updateRule(i, nr)} onRemove={removeRule} />)}
        </div>
      ) : (
        <div className="field mt">
          <label>unlang source</label>
          <div className="code-wrap" style={{ border: '1px solid var(--border)', borderRadius: 7, overflow: 'visible' }}>
            <pre ref={preRef} className="code-pre" aria-hidden="true">
              <code dangerouslySetInnerHTML={{ __html: highlight(form.code) || '&nbsp;' }} />
            </pre>
            <textarea ref={codeRef} className="code-editor" value={form.code} spellCheck={false}
              onScroll={(e) => { preRef.current.scrollTop = e.target.scrollTop; preRef.current.scrollLeft = e.target.scrollLeft; }}
              onChange={onCodeChange} onKeyDown={onCodeKey} />
          </div>
          {ac && (
            <div className="ac-list">
              {ac.list.map(s => <button key={s} className="ac-item" onClick={() => insertAc(s)}>{s}</button>)}
            </div>
          )}
          <div className="hint">Native unlang policy language — syntax highlighting, live validation and <span className="kbd-key">Enter</span> auto-complete. Safe-reload will run <span className="mono">radiusd -s</span> and verify post-reload health.</div>
        </div>
      )}

      {validation && (
        <div className="card mt" style={{ background: validation.valid ? 'var(--green-bg)' : 'var(--red-bg)' }}>
          <b style={{ color: validation.valid ? 'var(--green)' : 'var(--red)' }}>{validation.valid ? '✓ Syntax valid' : `✗ ${validation.errors.length} errors`}</b>
          {validation.errors.map((e, i) => <div key={i} className="mono mt" style={{ fontSize: 12 }}>line {e.line}: {e.message}</div>)}
          {validation.warnings.map((w, i) => <div key={'w' + i} className="mono mt" style={{ fontSize: 12, color: 'var(--yellow)' }}>warn line {w.line}: {w.message}</div>)}
        </div>
      )}

      {dryRun && (
        <div className="card mt">
          <h3>Dry Run Sandbox</h3>
          <div className="grid c3">
            <Field label="Username"><input className="input mono" value={dryForm.username} onChange={(e) => setDryForm(f => ({ ...f, username: e.target.value }))} /></Field>
            <Field label="Group"><select className="input" value={dryForm.group} onChange={(e) => setDryForm(f => ({ ...f, group: e.target.value }))}>{groups.map(g => <option key={g.id} value={g.name}>{g.name}</option>)}</select></Field>
            <Field label="NAS IP"><input className="input mono" value={dryForm.nas_ip} onChange={(e) => setDryForm(f => ({ ...f, nas_ip: e.target.value }))} /></Field>
          </div>
          <button className="btn sm mb" onClick={runDry}>Run Dry Run</button>
          <div><b>Verdict: </b><Badge tone={dryRun.verdict === 'reject' ? 'red' : 'green'}>{dryRun.verdict}</Badge>
            <span className="muted"> · reply: <span className="mono">{dryRun.reply}</span></span></div>
          <div className="mt">
            {dryRun.traces.map((t, i) => (
              <div key={i} className="row mb" style={{ fontSize: 12.5 }}>
                <Badge tone={t.status === 'matched' ? 'green' : t.status === 'no-match' ? 'gray' : 'yellow'}>{t.status}</Badge>
                <span className="mono">{t.detail}</span>
              </div>
            ))}
          </div>
          {dryRun.attributes.length > 0 && (
            <div className="mt"><div className="faint" style={{ fontSize: 11 }}>REPLY ATTRIBUTES</div>
              {dryRun.attributes.map((a, i) => <div key={i} className="mono" style={{ fontSize: 12, color: 'var(--cyan)' }}>{a[0]} = {a[1]}</div>)}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function PoliciesPage() {
  const [policies, setPolicies] = useState([]);
  const [editing, setEditing] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [reloadStage, setReloadStage] = useState('');
  const toast = useToast();
  const load = () => api('/policies').then(setPolicies).catch(() => {});
  useEffect(() => { load(); }, []);

  const reload = async () => {
    if (reloading) return;
    setReloading(true);
    setReloadStage('Restarting radiusd…');
    try {
      await api('/service/restart', { method: 'POST' });
      setReloadStage('Verifying post-reload health…');
      let ok = false;
      for (let i = 0; i < 5 && !ok; i++) {
        await new Promise(r => setTimeout(r, 400));
        const h = await api('/health').catch(() => null);
        if (h && h.service === 'running') ok = true;
      }
      toast(ok ? 'radiusd reloaded cleanly — health verified' : 'radiusd restarted, health pending', ok ? 'success' : 'error');
      load();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setReloading(false);
      setReloadStage('');
    }
  };

  return (
    <div>
      <div className="page-head">
        <div><h1>Policies & Routing</h1><div className="sub">Visual unlang builder, VLAN mapping and routing rules</div></div>
        <div className="actions">
          <button className="btn" onClick={reload} disabled={reloading}>⟳ Save & Reload</button>
          {reloading && <span className="muted" style={{ fontSize: 12.5 }}>{reloadStage}</span>}
          <button className="btn primary" onClick={() => setShowNew(true)}>+ New Policy</button>
        </div>
      </div>

      {reloading && (
        <div className="bar-track mb" style={{ marginTop: -8 }}>
          <div className="bar-fill" style={{ width: '60%', background: 'var(--blue)', animation: 'slidein 1.2s ease infinite alternate' }} />
        </div>
      )}

      <div className="grid c3">
        {policies.map(p => (
          <div key={p.id} className="card" onClick={() => setEditing(p)} style={{ cursor: 'pointer' }}>
            <div className="spread">
              <div><b>{p.name}</b> <Badge tone={p.mode === 'basic' ? 'blue' : 'purple'}>{p.mode}</Badge></div>
              <Toggle on={!!p.enabled} onChange={async (v) => { await api(`/policies/${p.id}`, { method: 'PUT', body: JSON.stringify({ enabled: v }) }); load(); }} />
            </div>
            <div className="faint" style={{ fontSize: 12, margin: '6px 0' }}>{p.description}</div>
            <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {(p.rules || []).map(r => r.enabled !== false && (
                <Badge key={r.id} tone={r.then?.action === 'reject' ? 'red' : 'green'}>
                  {r.when?.field} {r.when?.op} {r.when?.value} → {r.then?.action} {r.then?.value}
                </Badge>
              ))}
            </div>
          </div>
        ))}
      </div>

      {showNew && <PolicyEditor onClose={() => setShowNew(false)} onSaved={() => { setShowNew(false); load(); }} />}
      {editing && <PolicyEditor policy={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}
