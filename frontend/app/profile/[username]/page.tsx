'use client';

import { FormEvent, useState } from 'react';
import { useParams } from 'next/navigation';
import { api } from '../../../lib/api';
import ProfileView from '../../../components/ProfileView';
import { ProfileAccess } from '../../../components/Gateway';

export default function DirectProfilePage() {
  const { username } = useParams<{ username: string }>();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [data, setData] = useState<any>(null);
  async function submit(e: FormEvent) {
    e.preventDefault(); setError('');
    try { setData(await api(`/profile/${username}/access`, { method: 'POST', body: JSON.stringify({ pin }) }, 'none')); }
    catch (err: any) { setError(err.message); }
  }
  if (data) return <ProfileView data={data} />;
  return <ProfileAccess pin={pin} onPin={setPin} onUnlock={submit} error={error}/>;
}
