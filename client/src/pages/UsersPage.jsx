import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, fmtTime, fmtBytes } from '../api/client.js';
import { Badge, statusTone, Table, Modal, Field, useToast, Toggle } from '../components/ui.jsx';

function UserForm({ user, onClose, onSaved }) {
  const [groups, setGroups] = useState([]);
  const [form, setForm] = useState(user ? { ...user } : { username: '', password: 'radius', full_name: '', email: '', status: 'active', group_name: '', role: 'user', mfa_enabled: false, mac_address: '' });
  const toast = useToast();
  useEffect(() => { api('/groups').then(setGroups).catch(() => {}); }, []);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const save = async () => {
    try {
      const body = JSON.stringify({ ...form, group_name: form.group_name || undefined });
      if (user) await api(`/users/${user.id}`, { method: 'PUT', body });
      else await api('/users', { method: 'POST', body });
      toast(user ? 'User updated' : 'User created', 'success');
      onSaved();
    } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <Modal title={user ? `Edit ${user.username}` : 'New User'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <div className="grid c2">
        <Field label="Username"><input className="input mono" value={form.username} onChange={set('username')} /></Field>
        <Field label="Password" hint="Plaintext (demo) — hashed via crypt in production"><input className="input mono" value={form.password} onChange={set('password')} /></Field>
        <Field label="Full Name"><input className="input" value={form.full_name} onChange={set('full_name')} /></Field>
        <Field label="Email"><input className="input" value={form.email} onChange={set('email')} /></Field>
        <Field label="MAC Address" hint="For MAC-auth devices"><input className="input mono" placeholder="aa:bb:cc:dd:ee:ff" value={form.mac_address} onChange={set('mac_address')} /></Field>
        <Field label="Group"><select className="input" value={form.group_name || ''} onChange={set('group_name')}><option value="">— none —</option>{groups.map(g => <option key={g.id} value={g.name}>{g.name}</option>)}</select></Field>
        <Field label="Status"><select className="input" value={form.status} onChange={set('status')}><option>active</option><option>disabled</option><option>suspended</option></select></Field>
        <Field label="Role"><select className="input" value={form.role} onChange={set('role')}><option>user</option><option>operator</option><option>admin</option><option>device</option></select></Field>
      </div>
      <div className="row"><label className="muted" style={{ fontSize: 12.5 }}>Require MFA (token challenge)</label><Toggle on={!!form.mfa_enabled} onChange={(v) => setForm(f => ({ ...f, mfa_enabled: v }))} /></div>
    </Modal>
  );
}

function UserProfile({ id, onClose, onChanged }) {
  const [user, setUser] = useState(null);
  const [editing, setEditing] = useState(false);
  const toast = useToast();
  const load = () => api(`/users/${id}`).then(setUser).catch(() => {});
  useEffect(() => { load(); }, [id]);

  if (!user) return <Modal title="Loading profile…" onClose={onClose}><div className="empty">Loading</div></Modal>;

  const tlType = (t) => {
    if (t.includes('Reject')) return 'reject';
    if (t.includes('Accept')) return 'accept';
    if (t.includes('Challenge')) return 'challenge';
    if (t.includes('cert')) return 'cert';
    return '';
  };

  return (
    <Modal title={`${user.username} — Unified Profile`} wide onClose={onClose}
      footer={<>
        <button className="btn" onClick={() => setEditing(true)}>Edit</button>
        <button className="btn" onClick={() => window.open(`/accounting?user=${user.username}`, '_self')}>View Accounting</button>
        <button className="btn" onClick={onClose}>Close</button>
      </>}>
      <div className="grid c4 mb">
        <div className="card kpi"><h3>Status</h3><Badge tone={statusTone(user.status)} dot>{user.status}</Badge></div>
        <div className="card kpi"><h3>Group</h3><div className="mini-stat">{user.group_name || '—'}</div></div>
        <div className="card kpi"><h3>Role</h3><div className="mini-stat">{user.role}</div></div>
        <div className="card kpi"><h3>MFA</h3><Badge tone={user.mfa_enabled ? 'yellow' : 'gray'}>{user.mfa_enabled ? 'Enabled' : 'Off'}</Badge></div>
      </div>

      <div className="grid c2">
        <div className="card">
          <h3>Profile Details</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 6, fontSize: 12.5 }}>
            <span className="faint">Full name</span><span>{user.full_name || '—'}</span>
            <span className="faint">Email</span><span>{user.email || '—'}</span>
            <span className="faint">MAC</span><span className="mono">{user.mac_address || '—'}</span>
            <span className="faint">Created</span><span>{fmtTime(user.created_at)}</span>
            <span className="faint">Last login</span><span>{fmtTime(user.last_login)}</span>
          </div>
          <h3 className="mt">Assigned Policies / VLAN</h3>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <Badge tone="blue">VLAN via group {user.group_name || '—'}</Badge>
            <Badge tone="purple">Filter-Id from group attrs</Badge>
          </div>
        </div>

        <div className="card">
          <h3>Recent Auth Attempts ({user.auths?.length ?? 0})</h3>
          <div className="timeline" style={{ maxHeight: 240, overflowY: 'auto' }}>
            {user.auths?.map((a, i) => (
              <div key={i} className={`tl-item ${tlType(a.packet_type)}`}>
                <div className="row"><Badge tone={statusTone(a.packet_type === 'Access-Accept' ? 'accept' : a.packet_type === 'Access-Reject' ? 'reject' : 'challenge')}>{a.packet_type}</Badge>
                  <span className="mono faint">{a.nas_ip}</span><span className="faint">{a.eap_method}</span></div>
                <div className="tl-time">{fmtTime(a.ts)} {a.reject_reason ? `· ${a.reject_reason}` : `· ${a.response_time_ms}ms`}</div>
              </div>
            ))}
            {!user.auths?.length && <div className="empty">No auth attempts</div>}
          </div>
        </div>
      </div>

      <div className="grid c2 mt">
        <div className="card">
          <h3>Sessions ({user.sessions?.length ?? 0})</h3>
          <Table columns={[
            { key: 'status', label: 'Status', render: r => <Badge tone={statusTone(r.status)} dot>{r.status}</Badge> },
            { key: 'started_at', label: 'Started', render: r => fmtTime(r.started_at) },
            { key: 'vlan', label: 'VLAN', render: r => <span className="mono">{r.vlan}</span> },
            { key: 'bytes', label: 'Usage', render: r => fmtBytes((r.bytes_in || 0) + (r.bytes_out || 0)) },
          ]} rows={user.sessions || []} empty="No sessions" />
        </div>
        <div className="card">
          <h3>Certificates ({user.certs?.length ?? 0})</h3>
          {user.certs?.map(c => (
            <div key={c.id} className="row mb" style={{ justifyContent: 'space-between' }}>
              <div><b className="mono">{c.serial}</b><div className="faint">{c.cert_type} cert · expires {new Date(c.expires_at).toLocaleDateString()}</div></div>
              <Badge tone={statusTone(c.status)} dot>{c.status}</Badge>
            </div>
          ))}
          {!user.certs?.length && <div className="empty">No certificates issued</div>}
        </div>
      </div>

      <div className="card mt">
        <h3>Activity Timeline</h3>
        <div className="timeline" style={{ maxHeight: 260, overflowY: 'auto' }}>
          {user.timeline?.map((t, i) => (
            <div key={i} className={`tl-item ${tlType(t.type)}`}>
              <div style={{ fontSize: 12.5 }}>{t.detail}</div>
              <div className="tl-time">{fmtTime(t.ts)}</div>
            </div>
          ))}
        </div>
      </div>

      {editing && <UserForm user={user} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); onChanged(); }} />}
    </Modal>
  );
}

function GroupsPanel({ onChanged }) {
  const [groups, setGroups] = useState([]);
  const [users, setUsers] = useState([]);
  const [editing, setEditing] = useState(null);
  const toast = useToast();
  const load = () => { api('/groups').then(setGroups).catch(() => {}); api('/users?limit=100').then(setUsers).catch(() => {}); };
  useEffect(() => { load(); }, []);

  const assign = async (username, groupName) => {
    const u = users.find(x => x.username === username);
    if (!u) return;
    await api(`/users/${u.id}`, { method: 'PUT', body: JSON.stringify({ group_name: groupName }) }).catch(e => toast(e.message, 'error'));
    toast(`${username} → ${groupName}`, 'success');
    load(); onChanged();
  };

  return (
    <div className="grid c2">
      <div className="card">
        <h3>Groups (drag users from the right to assign)</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {groups.map(g => (
            <div key={g.id} className="card" style={{ background: 'var(--bg-elev)', padding: 12 }}
              onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const u = e.dataTransfer.getData('text/plain'); if (u) assign(u, g.name); }}>
              <div className="spread">
                <div><b>{g.name}</b> <Badge tone="blue">{g.member_count} members</Badge></div>
                <div className="row">
                  <button className="btn sm" onClick={() => setEditing(g)}>Edit</button>
                </div>
              </div>
              <div className="faint" style={{ fontSize: 12, margin: '6px 0' }}>{g.description}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {g.radius_attributes.map((a, i) => (
                  <div key={i} className="mono" style={{ fontSize: 11.5, color: 'var(--cyan)' }}>{a[0]} = {a[1]}</div>
                ))}
              </div>
              <div className="row mt" style={{ flexWrap: 'wrap', gap: 6 }}>
                {g.radius_attributes.filter(a => a[0] === 'Tunnel-Private-Group-Id').map((a, i) => <Badge key={i} tone="purple">VLAN {a[1]}</Badge>)}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="card mb">
          <h3>Users — drag onto a group to assign</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 320, overflowY: 'auto' }}>
            {users.map(u => (
              <div key={u.id} className="pill" style={{ cursor: 'grab', padding: '4px 10px' }}
                draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', u.username)} title={u.group_name}>
                {u.username} {u.group_name ? <span className="faint">· {u.group_name}</span> : ''}
              </div>
            ))}
          </div>
        </div>
        <div className="card">
          <h3>New Group</h3>
          <button className="btn" onClick={() => setEditing({ name: '', description: '', radius_attributes: [] })}>+ Create Group</button>
        </div>
      </div>
      {editing && <GroupForm group={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function GroupForm({ group, onClose, onSaved }) {
  const [form, setForm] = useState({ ...group });
  const toast = useToast();
  const [attrRow, setAttrRow] = useState('');
  const addAttr = () => {
    const parts = attrRow.split('=').map(s => s.trim());
    if (parts.length === 2) setForm(f => ({ ...f, radius_attributes: [...f.radius_attributes, parts] }));
    setAttrRow('');
  };
  const save = async () => {
    try {
      if (group.id) await api(`/groups/${group.id}`, { method: 'PUT', body: JSON.stringify(form) });
      else await api('/groups', { method: 'POST', body: JSON.stringify(form) });
      toast('Group saved', 'success'); onSaved();
    } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <Modal title={group.id ? `Edit ${group.name}` : 'Create Group'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} /></Field>
      <Field label="Description"><input className="input" value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} /></Field>
      <div className="field"><label>RADIUS Attributes</label>
        <div className="row mb"><input className="input mono flex1" placeholder="Tunnel-Private-Group-Id = 100" value={attrRow} onChange={(e) => setAttrRow(e.target.value)} /><button className="btn" onClick={addAttr}>+</button></div>
        {form.radius_attributes.map((a, i) => (
          <div key={i} className="row mb" style={{ fontSize: 12.5 }}>
            <span className="mono" style={{ color: 'var(--cyan)' }}>{a[0]} = {a[1]}</span>
            <button className="btn sm ghost" style={{ color: 'var(--red)' }} onClick={() => setForm(f => ({ ...f, radius_attributes: f.radius_attributes.filter((_, j) => j !== i) }))}>remove</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export default function UsersPage() {
  const { id } = useParams();
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [profileId, setProfileId] = useState(id ? Number(id) : null);
  const [tab, setTab] = useState('users');

  const load = () => {
    api(`/users?q=${encodeURIComponent(q)}${filter ? `&status=${filter}` : ''}`).then(setUsers).catch(() => {});
    api('/groups').then(setGroups).catch(() => {});
  };
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [q, filter]);
  useEffect(() => { if (id) setProfileId(Number(id)); }, [id]);

  const importRows = async () => {
    const text = prompt('Paste JSON array of users:\n[{"username":"bob","password":"x","email":"b@x.io","group_name":"Guests"}]');
    if (!text) return;
    try {
      const rows = JSON.parse(text);
      const r = await api('/users/import', { method: 'POST', body: JSON.stringify({ rows }) });
      toast(`Imported ${r.added}/${r.total} users`, 'success');
      load();
    } catch { alert('Invalid JSON'); }
  };

  return (
    <div>
      <div className="page-head">
        <div><h1>Identity & Access</h1><div className="sub">Users, groups, MAC addresses and device profiles</div></div>
        <div className="actions">
          <a className="btn" href="/api/users/export?format=csv">Export CSV</a>
          <a className="btn" href="/api/users/export?format=json">Export JSON</a>
          <button className="btn" onClick={importRows}>Import JSON</button>
          <button className="btn primary" onClick={() => setShowForm(true)}>+ New User</button>
        </div>
      </div>

      <div className="tabs">
        <button className={`tab ${tab === 'users' ? 'active' : ''}`} onClick={() => setTab('users')}>Users</button>
        <button className={`tab ${tab === 'groups' ? 'active' : ''}`} onClick={() => setTab('groups')}>Groups</button>
      </div>

      {tab === 'users' ? (
        <>
          <div className="row mb">
            <input className="input flex1" placeholder="Search by username, name, email, MAC…" value={q} onChange={(e) => setQ(e.target.value)} />
            <select className="input" style={{ width: 160 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All statuses</option><option>active</option><option>disabled</option><option>suspended</option>
            </select>
          </div>
          <Table onRowClick={(r) => setProfileId(r.id)} columns={[
            { key: 'username', label: 'User', render: r => <><b>{r.username}</b><div className="faint" style={{ fontSize: 11.5 }}>{r.full_name}</div></> },
            { key: 'email', label: 'Email', render: r => r.email || <span className="faint">—</span> },
            { key: 'group_name', label: 'Group', render: r => r.group_name ? <Badge tone="blue">{r.group_name}</Badge> : <span className="faint">—</span> },
            { key: 'mac_address', label: 'MAC', render: r => <span className="mono faint">{r.mac_address || '—'}</span> },
            { key: 'mfa_enabled', label: 'MFA', render: r => r.mfa_enabled ? <Badge tone="yellow">MFA</Badge> : <span className="faint">—</span> },
            { key: 'status', label: 'Status', render: r => <Badge tone={statusTone(r.status)} dot>{r.status}</Badge> },
            { key: 'role', label: 'Role', render: r => <span className="pill">{r.role}</span> },
          ]} rows={users} empty="No users match" />
        </>
      ) : (
        <GroupsPanel onChanged={load} />
      )}

      {showForm && <UserForm onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); load(); }} />}
      {profileId != null && <UserProfile id={profileId} onClose={() => setProfileId(null)} onChanged={load} />}
    </div>
  );
}
