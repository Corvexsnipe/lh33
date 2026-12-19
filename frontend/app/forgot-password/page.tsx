'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { api } from '../../lib/api';
import Gateway from '../../components/Gateway';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    try { const result = await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }, 'none'); setMessage(result.message || 'Reset instructions created.'); }
    catch (error: any) { setMessage(error.message); }
  }
  return <Gateway label="Account recovery" art="coast" title={<>Forgot your <em>password?</em></>} hint="Enter your account email to request a secure reset link.">
    <form onSubmit={submit} className="fields">
      <label>Email address<input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
      <button>Request reset link</button>
      {message && <p role="status" className="notice">{message}</p>}
      <Link href="/login">Back to login</Link>
    </form>
  </Gateway>;
}
