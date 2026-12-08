'use client';

import { useEffect, useRef, useState } from 'react';
import { normalizePermissions } from '../server/services/permissions.js';
import { requestApi } from './http.js';

const accessGroups = [
  { name: 'Operations', modules: [
    { id: 'dashboard', name: 'Dashboard', detail: 'Production, stock and dispatch overview' },
    { id: 'manufacturing', name: 'Manufacturing', detail: 'Production batches, inspections and restocks', write: true },
    { id: 'sales', name: 'Sales & Dispatch', detail: 'Sales orders, shipments and returns', write: true },
    { id: 'materials', name: 'Raw Materials', detail: 'Stock levels and material movement' },
    { id: 'bom', name: 'Bill of Material', detail: 'Recipes and version history', write: true },
    { id: 'workbook', name: 'Orders Workbook', detail: 'Imported worksheets and customer data' }
  ] },
  { name: 'Management', modules: [
    { id: 'purchases', name: 'Purchases', detail: 'Purchase orders and supplier pricing', write: true },
    { id: 'finance', name: 'Financial Analytics', detail: 'Financial reports and inventory costs' },
    { id: 'expenses', name: 'Operating Expenses', detail: 'Expense records. Access also grants Financial Analytics.', write: true }
  ] }
];

function accessLevel(grants, id) {
  if (grants.includes(id + '.write')) return 'manage';
  return grants.includes(id + '.read') ? 'view' : 'none';
}

function moduleCount(grants) {
  return accessGroups.flatMap(group => group.modules).filter(area => accessLevel(grants, area.id) !== 'none').length;
}

function accessSummary(count) {
  return count === 0 ? 'No module access' : count + (count === 1 ? ' module' : ' modules');
}

function initials(name) {
  return name.trim().split(/\s+/u).slice(0, 2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase();
}

export default function Members() {
  const [directory, setDirectory] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [requestVersion, setRequestVersion] = useState(0);
  const [editor, setEditor] = useState(null);
  const [search, setSearch] = useState('');
  const [accountFilter, setAccountFilter] = useState('all');
  const [status, setStatus] = useState('');
  const addButton = useRef(null);
  const opener = useRef(null);

  useEffect(() => {
    const aborter = new AbortController();
    requestApi('/members', { signal: aborter.signal }).then(setDirectory).catch(error => {
      if (!aborter.signal.aborted) setLoadError(error.message);
    });
    return () => aborter.abort();
  }, [requestVersion]);

  function openEditor(event, member = null) {
    opener.current = event.currentTarget;
    setStatus('');
    setEditor({ member });
  }

  function closeEditor() {
    setEditor(null);
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : addButton.current)?.focus());
  }

  function saveMember(saved) {
    setDirectory(previous => ({
      ...previous,
      members: [...previous.members.filter(account => account.id !== saved.id), saved]
        .sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email))
    }));
    setStatus(editor.member ? 'Saved changes for ' + saved.name + '.' : 'Created an account for ' + saved.name + '.');
    if (!editor.member || (accountFilter !== 'all' && saved.active !== (accountFilter === 'active'))) setAccountFilter('all');
    if (!editor.member) setSearch('');
    closeEditor();
  }

  const members = directory?.members ?? [];
  const query = search.trim().toLowerCase();
  const visible = members.filter(account =>
    (accountFilter === 'all' || account.active === (accountFilter === 'active')) &&
    (account.name.toLowerCase().includes(query) || account.email.toLowerCase().includes(query))
  );
  const addMember = <button ref={addButton} type="button" className="work-primary" onClick={event => openEditor(event)}>Add member</button>;

  return (
    <section className="work-card member-directory" aria-labelledby="directory-title">
      <div className="member-directory-header">
        <div>
          <h2 id="directory-title">Member directory</h2>
          <p>Manage who can sign in and which parts of the workspace they can use.</p>
        </div>
        {members.length > 0 && addMember}
      </div>

      <div role="status" className={status ? 'member-feedback' : 'sr-only'}>{status}</div>
      {loadError && <div className="member-empty">
        <p role="alert" className="sign-error">Couldn’t load members. {loadError}</p>
        <button type="button" className="work-button" onClick={() => {
          setLoadError('');
          setRequestVersion(value => value + 1);
        }}>Try again</button>
      </div>}
      {!directory && !loadError && <p className="member-empty" role="status">Loading members…</p>}

      {directory && members.length === 0 && <div className="member-empty">
        <h3>No members yet</h3>
        <p>Add your first member and choose what they can view or manage.</p>
        {addMember}
      </div>}

      {members.length > 0 && <>
        <div className="member-toolbar">
          <label className="work-field">Search members
            <input type="search" className="work-control" placeholder="Name or email" value={search}
              onChange={event => setSearch(event.target.value)} />
          </label>
          <div className="work-field">
            <label htmlFor="member-status-filter">Account status</label>
            <select id="member-status-filter" className="work-control" value={accountFilter} onChange={event => setAccountFilter(event.target.value)}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
          <p role="status" className="member-count">{visible.length} of {members.length} {members.length === 1 ? 'member' : 'members'}</p>
        </div>
        {visible.length > 0 ? (
          <ul className="member-list">
            {visible.map(account => (
              <li key={account.id} className="member-item">
                <div className="member-identity">
                  <span className="member-avatar" aria-hidden="true">{initials(account.name)}</span>
                  <div><strong>{account.name}</strong><span>{account.email}</span></div>
                </div>
                <div className="member-details">
                  <span className="member-status" data-active={account.active}>{account.active ? 'Active' : 'Disabled'}</span>
                  <span>{accessSummary(moduleCount(account.permissions))}</span>
                </div>
                <button type="button" className="work-button" aria-label={'Manage access for ' + account.name}
                  onClick={event => openEditor(event, account)}>Manage access</button>
              </li>
            ))}
          </ul>
        ) : <div className="member-empty">
          <h3>No matching members</h3>
          <button type="button" className="work-button" onClick={() => { setSearch(''); setAccountFilter('all'); }}>Clear filters</button>
        </div>}
      </>}

      {editor && <MemberEditor member={editor.member} onClose={closeEditor} onSave={saveMember} />}
    </section>
  );
}

function MemberEditor({ member, onClose, onSave }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const saving = useRef(false);
  const [grants, setGrants] = useState(() => normalizePermissions(member?.permissions ?? []));
  const [active, setActive] = useState(member?.active ?? true);
  const [resetPassword, setResetPassword] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const effectiveGrants = normalizePermissions(grants);
  const count = moduleCount(effectiveGrants);
  const hasExpenses = effectiveGrants.includes('expenses.read');
  const changed = hasPassword || active !== member?.active ||
    effectiveGrants.join(',') !== normalizePermissions(member?.permissions ?? []).join(',');

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    heading.current.focus();
    return () => element.close();
  }, []);

  function changeAccess(id, level) {
    setGrants(previous => {
      const next = previous.filter(permission => permission !== id + '.read' && permission !== id + '.write');
      if (level === 'view') next.push(id + '.read');
      if (level === 'manage') next.push(id + '.write');
      return next;
    });
  }

  async function submit(event) {
    event.preventDefault();
    if (saving.current || (member && !changed)) return;

    const form = new FormData(event.currentTarget);
    const payload = { permissions: effectiveGrants };
    if (form.get('password')) payload.password = form.get('password');
    if (member) payload.active = active;
    else {
      payload.name = form.get('name');
      payload.email = form.get('email');
    }

    saving.current = true;
    setPending(true);
    setError('');
    try {
      const saved = await requestApi(member ? '/members/' + encodeURIComponent(member.id) : '/members', {
        method: member ? 'PATCH' : 'POST', body: JSON.stringify(payload)
      });
      onSave(saved);
    } catch (err) {
      setError(err.message);
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="member-dialog" aria-labelledby="member-editor-title"
      onCancel={event => { event.preventDefault(); if (!saving.current) onClose(); }}>
      <form onSubmit={submit} aria-busy={pending}>
        <div className="member-dialog-header">
          <h2 id="member-editor-title" ref={heading} tabIndex={-1}>{member ? 'Manage access' : 'Add member'}</h2>
          {member && <p><strong>{member.name}</strong> · {member.email}</p>}
        </div>
        <div className="member-dialog-body custom-scrollbar">
          <fieldset className="member-fields" disabled={pending}>
            <legend>{member ? 'Account settings' : 'Account details'}</legend>
            {member ? <>
              <label className="member-toggle">
                <input type="checkbox" checked={active} onChange={event => setActive(event.target.checked)} />
                <span><strong>Allow sign-in</strong><small>Turning this off signs the member out and blocks future sign-ins.</small></span>
              </label>
              <div className="member-password-reset">
                <button type="button" className="work-button" aria-expanded={resetPassword} onClick={() => {
                  setResetPassword(!resetPassword);
                  setHasPassword(false);
                  setShowPassword(false);
                }}>{resetPassword ? 'Cancel password reset' : 'Reset password'}</button>
                {resetPassword && <PasswordField edit visible={showPassword} setVisible={setShowPassword} onChange={setHasPassword} />}
              </div>
            </> : <>
              <label className="work-field">Full name
                <input className="work-control" name="name" autoComplete="off" maxLength={100} required />
              </label>
              <label className="work-field">Work email
                <input className="work-control" name="email" type="email" autoComplete="off" maxLength={254} required />
              </label>
              <PasswordField visible={showPassword} setVisible={setShowPassword} onChange={setHasPassword} />
            </>}
          </fieldset>
          <fieldset className="member-access" disabled={pending}>
            <legend>Workspace access</legend>
            <p>Choose access by module. Manage includes viewing and making changes.</p>
            {accessGroups.map(group => (
              <section className="access-group" key={group.name} aria-labelledby={'access-' + group.name}>
                <h3 id={'access-' + group.name}>{group.name}</h3>
                {group.modules.map(area => {
                  const included = area.id === 'finance' && hasExpenses;
                  return <div key={area.id} className="access-row">
                    <div><label htmlFor={'grant-' + area.id}>{area.name}</label>
                      <p id={'grant-detail-' + area.id}>{area.detail}</p></div>
                    <select id={'grant-' + area.id} className="work-control" aria-describedby={'grant-detail-' + area.id}
                      value={included ? 'included' : accessLevel(effectiveGrants, area.id)}
                      disabled={included} onChange={event => changeAccess(area.id, event.target.value)}>
                      {included ? <option value="included">View via expenses</option> : <>
                        <option value="none">No access</option>
                        <option value="view">View</option>
                        {area.write && <option value="manage">Manage</option>}
                      </>}
                    </select>
                  </div>;
                })}
              </section>
            ))}
          </fieldset>
        </div>
        <div className="member-dialog-footer">
          {error && <p className="sign-error" role="alert">{error}</p>}
          <p role="status">{count ? accessSummary(count) + ' accessible' : 'No module access'}</p>
          <div className="member-dialog-actions">
            <button type="button" className="work-button" disabled={pending} onClick={onClose}>Cancel</button>
            <button type="submit" className="work-primary" disabled={pending || (Boolean(member) && !changed)}>
              {pending ? 'Saving…' : member ? 'Save changes' : 'Create member'}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

function PasswordField({ edit = false, visible, setVisible, onChange }) {
  return <div className="work-field member-password">
    <label htmlFor="member-password">{edit ? 'New password' : 'Initial password'}</label>
    <div className="sign-password">
      <input className="work-control" id="member-password" name="password" type={visible ? 'text' : 'password'}
        autoComplete="new-password" minLength={12} maxLength={72} aria-describedby="member-password-hint"
        required={!edit} onChange={event => onChange(Boolean(event.target.value))} />
      <button type="button" aria-controls="member-password" onClick={() => setVisible(!visible)}>
        {visible ? 'Hide' : 'Show'}
      </button>
    </div>
    <p id="member-password-hint">{edit ? 'Leave blank to keep the current password. A reset signs the member out.' : 'Use at least 12 characters and share it privately with the member.'}</p>
  </div>;
}
