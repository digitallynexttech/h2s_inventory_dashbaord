'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';

export default function SignIn() {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setError('');
    setPending(true);
    try {
      const result = await signIn('credentials', {
        email: data.get('email'), password: data.get('password'), remember: data.has('remember') ? 'true' : 'false',
        redirect: false, redirectTo: '/workspace'
      });
      if (result?.error) {
        setError(result.code === 'rate_limited' ? 'Too many sign-in attempts. Try again in 15 minutes.' : 'Invalid email or password.');
        return;
      }
      form.reset();
      router.replace('/workspace');
      router.refresh();
    } catch {
      setError('Sign-in is unavailable. Try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="sign-in" aria-label="Hard2Soft sign-in">
      <div className="sign-card">
        <section className="sign-story">
          <div>
            <div className="sign-brand">
              <img src="/logo.png" alt="" width="46" height="46" />
              <div><strong>Hard2Soft</strong><small>Enterprise Inventory OS</small></div>
            </div>
            <h1>Welcome to Hard2Soft</h1>
            <p>One workspace for factory production, raw material inventory, and customer dispatch.</p>
            <ul>
              <li>Raw material levels and stock movements</li>
              <li>Manufacturing batches and bills of material</li>
              <li>Sales, dispatch, and the orders workbook</li>
            </ul>
          </div>
        </section>
        <section className="sign-panel">
          <h2>Sign in to your workspace</h2>
          <p>Use the work email and password assigned to your account.</p>
          <form id="signInForm" onSubmit={submit}>
            <div className="sign-field">
              <label htmlFor="signEmail">Work email address</label>
              <input className="sign-input" type="email" id="signEmail" name="email" autoComplete="username" placeholder="you@example.com" required />
            </div>
            <div className="sign-field">
              <label htmlFor="signPassword">Password</label>
              <div className="sign-password">
                <input className="sign-input" type={visible ? 'text' : 'password'} id="signPassword" name="password" autoComplete="current-password" placeholder="Enter your password" required />
                <button type="button" aria-controls="signPassword" aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button>
              </div>
            </div>
            <label className="sign-remember"><input type="checkbox" name="remember" /> Remember this device for 30 days</label>
            {error && <p className="sign-error" role="alert">{error}</p>}
            <button type="submit" className="sign-submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'} <span aria-hidden="true">→</span></button>
          </form>
          <footer className="sign-foot">Hard2Soft operations workspace</footer>
        </section>
      </div>
    </main>
  );
}
