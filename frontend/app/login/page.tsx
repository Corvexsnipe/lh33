'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api';
import Gateway from '../../components/Gateway';
import Link from 'next/link';

export default function LoginPage() {
  const router = useRouter();
  const [form, setForm] = useState({ identifier: '', password: '' });
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      const data = await api('/auth/login', { method: 'POST', body: JSON.stringify(form) }, 'none');
      localStorage.setItem('luma_token', data.token);
      router.push('/dashboard');
    } catch (err: any) { setError(err.message); }
  }
  return <Gateway label="Customer login" title={<>Welcome <em>back.</em></>} hint="Log in to add memories and edit your couple profile.">
    <form onSubmit={submit} className="fields">
      <label>Email or username<input required autoComplete="username" value={form.identifier} onChange={e => setForm({ ...form, identifier: e.target.value })} /></label>
      <label>Password<input required type="password" autoComplete="current-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
      <Link href="/forgot-password" className="forgot">Forgot password?</Link>
      <button>Log in</button>
      {error && <p role="alert" className="notice">{error}</p>}
    </form>
    <p className="gate-tail">New here? Scan your Couple Card to activate it.</p>
  </Gateway>;
}
