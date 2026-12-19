'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api';
import Gateway from '../../components/Gateway';

export default function AdminLogin() {
  const router = useRouter();
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      const data = await api('/admin/login', { method: 'POST', body: JSON.stringify(form) }, 'none');
      localStorage.setItem('luma_admin_token', data.token);
      router.push('/luma-hearts-admin-panel/dashboard');
    } catch (err: any) { setError(err.message); }
  }
  return <Gateway art="admin" label="Owner portal" title={<>Admin <em>login.</em></>} hint="Sign in to manage cards, customers and site content.">
    <form onSubmit={submit} className="fields">
      <label>Username<input required autoComplete="username" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} /></label>
      <label>Password<input required type="password" autoComplete="current-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></label>
      <button>Log in</button>
      {error && <p role="alert" className="notice">{error}</p>}
    </form>
  </Gateway>;
}
