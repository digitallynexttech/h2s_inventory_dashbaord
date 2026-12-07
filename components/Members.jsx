'use client';

import { useEffect, useState } from 'react';
import { requestApi } from './http.js';

export default function Members() {
  const [directory, setDirectory] = useState(null);
  const [selection, setSelection] = useState(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);
  const member = directory?.members.find(account => account.id === selection);

  useEffect(() => {
    const aborter = new AbortController();
    requestApi('/members', { signal: aborter.signal }).then(setDirectory).catch(err => {
      if (err.name !== 'AbortError') setError(err.message);
    });
    return () => aborter.abort();
  }, []);

  function select(id) {
    setSelection(id);
    setRevision(value => value + 1);
    setError('');
    setStatus('');
  }

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = { permissions: form.getAll('permissions') };
    if (form.get('password')) payload.password = form.get('password');
    if (member) {
      payload.active = form.has('active');
    } else {
      payload.name = form.get('name');
      payload.email = form.get('email');
    }

    setPending(true);
    setError('');
    setStatus('');
    try {
      const saved = await requestApi(member ? '/members/' + member.id : '/members', {
        method: member ? 'PATCH' : 'POST', body: JSON.stringify(payload)
      });
      setDirectory(previous => ({
        ...previous, members: [...previous.members.filter(account => account.id !== saved.id), saved]
          .sort((a, b) => a.name.localeCompare(b.name))
      }));
      select(saved.id);
      setStatus(member ? 'Member updated.' : 'Member created.');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending(false);
    }
  }

  if (!directory) return <p role={error ? 'alert' : 'status'}>{error || 'Loading members…'}</p>;
  return (
    <div className="member-grid">
      <section className="work-card">
        <div className="work-lead">
          <div><h3>Members</h3><p>Create an account or choose a member to update their access.</p></div>
          <button type="button" className="work-primary" onClick={() => select(null)} disabled={pending}>New member</button>
        </div>
        <div className="member-list">
          {directory.members.length === 0 && <p>No member accounts yet.</p>}
          {directory.members.map(account => (
            <button type="button" key={account.id} className="member-item" aria-pressed={selection === account.id}
              onClick={() => select(account.id)} disabled={pending}>
              <span><strong>{account.name}</strong><small>{account.email}</small></span>
              <span className="member-status">{account.active ? 'Active' : 'Disabled'}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="work-card">
        <div className="work-lead"><h3>{member?.name || 'Create a member'}</h3></div>
        <form className="work-form" key={revision} onSubmit={submit}>
          {member ? <label className="sign-remember"><input type="checkbox" name="active" defaultChecked={member.active} /> Account enabled</label> : <>
            <label className="work-field">Full name<input className="work-control" name="name" maxLength={100} required /></label>
            <label className="work-field">Work email<input className="work-control" name="email" type="email" maxLength={254} required /></label>
          </>}
          <label className="work-field">{member ? 'New password (optional)' : 'Initial password'}
            <input className="work-control" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required={!member} />
          </label>
          <fieldset className="permission-list">
            <legend>Member permissions</legend>
            <p>Manage permissions include view access. Operating expenses also include financial reports.</p>
            {directory.permissions.map(permission => (
              <label key={permission.id}><input type="checkbox" name="permissions" value={permission.id}
                defaultChecked={member?.permissions.includes(permission.id)} />{permission.label}</label>
            ))}
          </fieldset>
          {error && <p className="sign-error" role="alert">{error}</p>}
          {status && <p role="status">{status}</p>}
          <button type="submit" className="work-primary" disabled={pending}>{member ? 'Save permissions' : 'Create member'}</button>
        </form>
      </section>
    </div>
  );
}
