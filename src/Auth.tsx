import { IonButton } from '@ionic/react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Baby } from 'lucide-react';
import { backendUrl, errorMessage, pb } from './api';

export default function Auth() {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    const data = new FormData(e.currentTarget);
    const email = String(data.get('email')).trim();
    const password = String(data.get('password') || '');
    try {
      if (mode === 'reset') {
        await pb.collection('users').requestPasswordReset(email);
        setMessage('If an account exists, a reset email will arrive shortly. Local development requires SMTP configuration.');
      } else {
        if (mode === 'register') {
          await pb.collection('users').create({ name: String(data.get('name')).trim(), email, password, passwordConfirm: String(data.get('confirm')) });
        }
        await pb.collection('users').authWithPassword(email, password);
      }
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return <main className="auth-shell">
    <div className="auth-brand"><Baby size={38} /><h1>BabySteps</h1><p>Little moments. A little more peace of mind.</p></div>
    <form className="card entry-form" onSubmit={submit}>
      <h2>{mode === 'login' ? 'Welcome back' : mode === 'register' ? 'Create your account' : 'Reset your password'}</h2>
      {mode === 'register' && <label>Your name<input name="name" autoComplete="name" maxLength={100} required /></label>}
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      {mode !== 'reset' && <label>Password<input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required /></label>}
      {mode === 'register' && <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" minLength={8} required /></label>}
      {error && <p role="alert" className="error">{error}</p>}
      {message && <p role="status">{message}</p>}
      <IonButton type="submit" fill="solid" className="primary" disabled={busy}><span className="button-content">{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Send reset email'}</span></IonButton>
      <div className="auth-options">{(['login', 'register', 'reset'] as const).filter(m => m !== mode).map(m =>
        <IonButton fill="outline" type="button" disabled={busy} key={m} onClick={() => { setMode(m); setError(''); setMessage(''); }}><span className="button-content">{m === 'login' ? 'Sign in' : m === 'register' ? 'Create account' : 'Forgot password?'}</span></IonButton>)}</div>
    </form>
    <p className="muted">Your logs sync privately to {new URL(backendUrl).host}. Milestone uploads stay on your device.</p>
  </main>;
}
