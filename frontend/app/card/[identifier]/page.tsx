'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { api } from '../../../lib/api';
import ProfileView from '../../../components/ProfileView';
import Gateway, { ProfileAccess } from '../../../components/Gateway';
import Link from 'next/link';

export default function CardPage() {
  const { identifier } = useParams<{ identifier: string }>();
  const router = useRouter();
  const [card, setCard] = useState<any>(null);
  const [pin, setPin] = useState('');
  const [profileData, setProfileData] = useState<any>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<any>({});
  const [file, setFile] = useState<File | null>(null);

  useEffect(() => { api(`/card/${identifier}`, {}, 'none').then(setCard).catch((e) => setError(e.message)); }, [identifier]);

  async function unlock(e: FormEvent) {
    e.preventDefault(); setError('');
    try { setProfileData(await api(`/card/${identifier}/access`, { method: 'POST', body: JSON.stringify({ pin }) }, 'none')); }
    catch (err: any) { setError(err.message); }
  }

  async function register(e: FormEvent) {
    e.preventDefault(); setError('');
    try {
      const data = new FormData();
      Object.entries(form).forEach(([key, value]) => data.append(key, String(value ?? '')));
      if (file) data.append('profilePicture', file);
      const result = await api(`/auth/register-card/${identifier}`, { method: 'POST', body: data }, 'none');
      localStorage.setItem('luma_token', result.token);
      router.push(`/profile/${encodeURIComponent(result.username)}`);
    } catch (err: any) { setError(err.message); }
  }

  if (profileData) return <ProfileView data={profileData} />;
  if (!card) return <Gateway label="Couple Card" art="hands" title={error ? 'Card unavailable' : 'Opening your card…'}>
    {error && <><p role="alert" className="notice">{error}</p><Link className="lh-text" href="/contact-us">Contact support</Link></>}
  </Gateway>;
  if (card.status === 'ACTIVATED') return <ProfileAccess pin={pin} onPin={setPin} error={error} required={card.pinRequired} onUnlock={unlock}/>;
  return <Gateway art="activate" label={`Card activation · ${card.cardId}`} title={<>Start your <em>story.</em></>} hint="Create your couple profile to activate this card.">
      <form onSubmit={register} className="fields md:grid-cols-2">
        <h2 className="lh-kicker md:col-span-2">01 · About you</h2>
        <label>Partner One Name<input required onChange={e => setForm({ ...form, partnerOneName: e.target.value })} /></label>
        <label>Partner Two Name<input required onChange={e => setForm({ ...form, partnerTwoName: e.target.value })} /></label>
        <label>Date of First Meeting<input type="date" onChange={e => setForm({ ...form, firstMeetingDate: e.target.value })} /></label>
        <label>Anniversary Date<input type="date" onChange={e => setForm({ ...form, anniversaryDate: e.target.value })} /></label>
        <label className="md:col-span-2">Couple Profile Picture<input type="file" accept="image/*" onChange={e => setFile(e.target.files?.[0] || null)} /></label>
        <h2 className="lh-kicker md:col-span-2">02 · Dashboard login</h2>
        <label>Username<input required minLength={3} maxLength={80} pattern="[a-zA-Z0-9_.\-]+" onChange={e => setForm({ ...form, username: e.target.value })} /></label>
        <label>Email Address<input required type="email" onChange={e => setForm({ ...form, email: e.target.value })} /></label>
        <label>Account Password<input required minLength={8} placeholder="8+ characters" type="password" onChange={e => setForm({ ...form, password: e.target.value })} /></label>
        <label>Confirm Password<input required type="password" onChange={e => setForm({ ...form, confirmPassword: e.target.value })} /></label>
        <h2 className="lh-kicker md:col-span-2">03 · Profile privacy</h2>
        <label>Create Couple PIN<input required inputMode="numeric" placeholder="4–12 digits" pattern="[0-9]{4,12}" type="password" onChange={e => setForm({ ...form, pin: e.target.value })} /></label>
        <label>Confirm PIN<input required inputMode="numeric" type="password" onChange={e => setForm({ ...form, confirmPin: e.target.value })} /></label>
        <button className="md:col-span-2">Create Couple Profile</button>
      </form>
    {error && <p role="alert" className="notice mt-4">{error}</p>}
  </Gateway>;
}
