'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useState } from 'react';
import { api } from '../../lib/api';
import Gateway from '../../components/Gateway';

function ResetForm() {
  const params = useSearchParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setMessage('Passwords do not match');
    try { await api('/auth/reset-password', { method: 'POST', body: JSON.stringify({ token: params.get('token') || '', password }) }, 'none'); setMessage('Password reset. You can now log in.'); }
    catch (error: any) { setMessage(error.message); }
  }
  return <form onSubmit={submit} className="fields">
    <label>New password<input required minLength={8} type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
    <label>Confirm password<input required type="password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
    <button>Reset password</button>
    {message && <p role="status" className="notice">{message}</p>}
    <Link href="/login">Back to login</Link>
  </form>;
}

export default function ResetPasswordPage() {
  return <Gateway label="Account recovery" art="coast" title={<>A new <em>password.</em></>} hint="Choose a password with at least 8 characters.">
    <Suspense fallback={<p>Loading…</p>}><ResetForm /></Suspense>
  </Gateway>;
}
