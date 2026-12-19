'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, mediaUrl } from '../../lib/api';

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [profile, setProfile] = useState<any>({});
  const [media, setMedia] = useState<any>({ category: 'PHOTO', visibility: 'PRIVATE' });
  const [file, setFile] = useState<File | null>(null);
  const [memory, setMemory] = useState<any>({ visibility: 'PRIVATE' });
  const [album, setAlbum] = useState({ type: 'PHOTO', name: '' });
  const [account, setAccount] = useState<any>({});
  const [security, setSecurity] = useState<any>({});
  const [message, setMessage] = useState('');
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [panel, setPanel] = useState('Profile');

  async function load() {
    try {
      const result = await api('/me/profile');
      setData(result); setProfile(result.profile || {}); setAccount({ username: result.profile?.username || '', email: result.profile?.email || '' });
      const entries = await Promise.all((result.photos || []).concat(result.videos || []).map(async (m: any) => [m.media_id, m.visibility === 'PRIVATE' ? await mediaUrl(m.media_id).catch(() => '') : `${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}/media/${m.media_id}/file`]));
      setUrls(Object.fromEntries(entries));
    } catch { router.push('/login'); }
  }
  useEffect(() => { load(); }, []);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/me/profile', { method: 'PUT', body: JSON.stringify({
        partner_one_name: profile.partner_one_name, partner_two_name: profile.partner_two_name,
        romantic_introduction: profile.romantic_introduction || null, love_story: profile.love_story || null,
        first_meeting_date: profile.first_meeting_date?.slice?.(0,10) || null, anniversary_date: profile.anniversary_date?.slice?.(0,10) || null,
        welcome_message: profile.welcome_message || null, theme: profile.theme, background: profile.background, visibility: profile.visibility
      })});
      setMessage('Profile saved'); load();
    } catch (error: any) {
      setMessage(error.message || 'Profile could not be saved');
    }
  }

  async function uploadMedia(e: FormEvent) {
    e.preventDefault();
    if (!file) return setMessage('Choose a file first');
    const body = new FormData();
    Object.entries(media).forEach(([key, value]) => body.append(key, String(value)));
    body.append('file', file);
    await api('/me/media', { method: 'POST', body });
    setFile(null); setMessage('Media uploaded'); load();
  }

  async function createAlbum(e: FormEvent) {
    e.preventDefault(); await api('/me/albums', { method: 'POST', body: JSON.stringify(album) }); setAlbum({ type: 'PHOTO', name: '' }); setMessage('Album created'); load();
  }

  async function createMemory(e: FormEvent) {
    e.preventDefault(); await api('/me/memories', { method: 'POST', body: JSON.stringify(memory) }); setMemory({ visibility: 'PRIVATE' }); setMessage('Memory saved'); load();
  }

  async function updateMedia(id: string, patch: any) { await api(`/me/media/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }); load(); }
  async function removeMedia(id: string) { if (confirm('Delete this media item?')) { await api(`/me/media/${id}`, { method: 'DELETE' }); load(); } }
  async function saveAccount(e: FormEvent) {
    e.preventDefault();
    try { await api('/me', { method: 'PUT', body: JSON.stringify(account) }); setMessage('Account details saved'); load(); } catch (error: any) { setMessage(error.message); }
  }
  async function changePassword(e: FormEvent) {
    e.preventDefault();
    try { await api('/me/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: security.currentPassword, newPassword: security.newPassword }) }); setSecurity({ ...security, currentPassword: '', newPassword: '' }); setMessage('Password changed'); } catch (error: any) { setMessage(error.message); }
  }
  async function changePin(e: FormEvent) {
    e.preventDefault();
    try { await api('/me/change-pin', { method: 'POST', body: JSON.stringify({ currentPin: security.currentPin, newPin: security.newPin }) }); setSecurity({ ...security, currentPin: '', newPin: '' }); setMessage('PIN changed'); } catch (error: any) { setMessage(error.message); }
  }
  async function removeMemory(id: string) { if (confirm('Delete this memory?')) { await api(`/me/memories/${id}`, { method: 'DELETE' }); load(); } }
  async function replaceMedia(item: any, replacement: File | null) {
    if (!replacement) return;
    const body = new FormData(); body.append('category', item.mime_type?.startsWith('video/') ? 'VIDEO' : 'PHOTO'); body.append('file', replacement);
    try { await api(`/me/media/${item.media_id}/replace`, { method: 'POST', body }); setMessage('Media replaced'); load(); } catch (error: any) { setMessage(error.message); }
  }
  async function renameAlbum(type: string, item: any) {
    const name = prompt('Album name', item.name); if (!name) return;
    await api(`/me/albums/${type}/${item.id}`, { method: 'PUT', body: JSON.stringify({ name, description: item.description || undefined }) }); load();
  }
  async function editMemory(item: any) {
    const title = prompt('Memory title', item.title); if (!title) return;
    const description = prompt('Memory description', item.description || '') ?? item.description;
    await api(`/me/memories/${item.id}`, { method: 'PUT', body: JSON.stringify({ title, description, memory_date: item.memory_date?.slice?.(0,10) || null, visibility: item.visibility }) }); load();
  }

  if (!data) return <main className="section" role="status">Opening your dashboard…</main>;
  const p = data.profile;
  return <main className="studio"><section className="lh-wrap">
    <header className="studio-banner">
      <div><p className="lh-kicker">Couple dashboard</p>
        <h1>{p.partner_one_name} <i>&amp;</i> {p.partner_two_name}</h1>
        <p>@{p.username} · Lifetime membership{p.card_id && ` · ${p.card_id}`}</p>
      </div>
      <a className="btn btn-secondary" href={`/profile/${encodeURIComponent(p.username)}`} target="_blank" rel="noopener">View profile <span aria-hidden="true">↗</span></a>
    </header>
    <nav className="studio-tabs" aria-label="Dashboard">
      {['Profile','Media & albums','Gallery','Memories','Account'].map(name =>
        <button key={name} aria-pressed={panel === name} onClick={() => { setPanel(name); setMessage(''); }}>{name}</button>)}
    </nav>
    {message && <p className="notice mb-5" role="status">{message}</p>}
    <div className={panel === 'Profile' ? 'profile-editor' : 'hidden'}>
      <aside className="card">
        <h2>Your collection</h2>
        {['Photos','Videos','Memories'].map(name => <button key={name} onClick={() => setPanel(name === 'Memories' ? name : 'Gallery')}>
          {name}<b>{data[name.toLowerCase()]?.length || 0}</b>
        </button>)}
        <button onClick={() => setPanel('Media & albums')}>Upload media <span aria-hidden="true">+</span></button>
        <button onClick={() => setPanel('Memories')}>Add memory <span aria-hidden="true">+</span></button>
      </aside>
      <form onSubmit={saveProfile} className="card grid gap-4"><h2 className="font-serif text-3xl text-wine">Couple Profile</h2>
        <div className="grid gap-4 md:grid-cols-2"><label>Partner One<input value={profile.partner_one_name || ''} onChange={e => setProfile({ ...profile, partner_one_name: e.target.value })} /></label><label>Partner Two<input value={profile.partner_two_name || ''} onChange={e => setProfile({ ...profile, partner_two_name: e.target.value })} /></label></div>
        <label>Romantic Introduction<textarea value={profile.romantic_introduction || ''} onChange={e => setProfile({ ...profile, romantic_introduction: e.target.value })} /></label>
        <label>Love Story<textarea rows={5} value={profile.love_story || ''} onChange={e => setProfile({ ...profile, love_story: e.target.value })} /></label>
        <div className="grid gap-4 md:grid-cols-2"><label>First Meeting<input type="date" value={(profile.first_meeting_date || '').slice(0,10)} onChange={e => setProfile({ ...profile, first_meeting_date: e.target.value })} /></label><label>Anniversary<input type="date" value={(profile.anniversary_date || '').slice(0,10)} onChange={e => setProfile({ ...profile, anniversary_date: e.target.value })} /></label></div>
        <label>Welcome Message<textarea value={profile.welcome_message || ''} onChange={e => setProfile({ ...profile, welcome_message: e.target.value })} /></label>
        <div className="grid gap-4 md:grid-cols-3"><label>Theme<input value={profile.theme || ''} onChange={e => setProfile({ ...profile, theme: e.target.value })} /></label><label>Background<input value={profile.background || ''} onChange={e => setProfile({ ...profile, background: e.target.value })} /></label><label>Visibility<select value={profile.visibility || 'PRIVATE'} onChange={e => setProfile({ ...profile, visibility: e.target.value })}><option>PRIVATE</option><option>PUBLIC</option></select></label></div>
        <button>Save Profile</button>
      </form>
    </div>
    <div className={panel === 'Media & albums' ? 'studio-pair' : 'hidden'}>
        <form onSubmit={uploadMedia} className="card grid gap-4"><h2 className="font-serif text-3xl text-wine">Upload Media</h2>
          <div className="grid gap-4 md:grid-cols-2"><label>Category<select value={media.category} onChange={e => setMedia({ ...media, category: e.target.value })}><option>PROFILE</option><option>COVER</option><option>PHOTO</option></select></label><label>Visibility<select value={media.visibility} onChange={e => setMedia({ ...media, visibility: e.target.value })}><option>PRIVATE</option><option>PUBLIC</option><option>QR</option></select></label></div>
          <label>Title<input value={media.title || ''} onChange={e => setMedia({ ...media, title: e.target.value })} /></label><label>Album<select value={media.albumId || ''} onChange={e => setMedia({ ...media, albumId: e.target.value })}><option value="">No album</option>{data.photoAlbums?.map((a: any) => <option value={a.id} key={a.id}>{a.name}</option>)}</select></label>
          <label>File<input required type="file" accept="image/*" onChange={e => setFile(e.target.files?.[0] || null)} /></label><button>Upload</button>
        </form>
        <form onSubmit={createAlbum} className="card grid gap-4"><h2 className="font-serif text-3xl text-wine">Create Album</h2><div className="flex gap-3"><select className="!w-32" value={album.type} onChange={e => setAlbum({ ...album, type: e.target.value })}><option>PHOTO</option></select><input required placeholder="Album name" value={album.name} onChange={e => setAlbum({ ...album, name: e.target.value })} /><button>Create</button></div><div className="grid gap-2 text-sm">{(data.photoAlbums || []).map((item: any) => <div className="flex items-center justify-between" key={item.id}><span>Photo album: {item.name}</span><button type="button" className="btn-secondary" onClick={() => renameAlbum('PHOTO', item)}>Rename</button></div>)}{(data.videoAlbums || []).map((item: any) => <div className="flex items-center justify-between" key={item.id}><span>Video album: {item.name}</span><button type="button" className="btn-secondary" onClick={() => renameAlbum('VIDEO', item)}>Rename</button></div>)}</div></form>
    </div>
    <div className={panel === 'Gallery' ? 'studio-pair gallery' : 'hidden'}>
      <section className="card"><h2 className="font-serif text-3xl text-wine">Photo Gallery Management</h2><div className="mt-5 grid gap-4 md:grid-cols-2">{data.photos?.map((photo: any) => <div className="rounded-2xl border border-rose/10 p-3" key={photo.id}>{urls[photo.media_id] && <img className="aspect-square w-full rounded-xl object-cover" src={urls[photo.media_id]} />}<p className="mt-2 font-semibold text-wine">{photo.title || 'Untitled'}</p><div className="mt-2 flex flex-wrap gap-2"><select value={photo.visibility} onChange={e => updateMedia(photo.media_id, { visibility: e.target.value })}><option>PRIVATE</option><option>PUBLIC</option><option>QR</option></select><button type="button" className="btn btn-secondary" onClick={() => updateMedia(photo.media_id, { featured: !photo.featured })}>{photo.featured ? 'Unfeature' : 'Feature'}</button><button type="button" className="btn btn-secondary" onClick={() => removeMedia(photo.media_id)}>Delete</button><label className="btn btn-secondary cursor-pointer">Replace<input type="file" accept="image/*" className="hidden" onChange={e => replaceMedia(photo, e.target.files?.[0] || null)} /></label></div></div>)}</div></section>
      <section className="card"><h2 className="font-serif text-3xl text-wine">Video Management</h2><div className="mt-5 grid gap-4">{data.videos?.map((video: any) => <div className="rounded-2xl border border-rose/10 p-3" key={video.id}>{urls[video.media_id] && <video controls className="w-full rounded-xl" src={urls[video.media_id]} />}<p className="mt-2 font-semibold text-wine">{video.title || 'Untitled video'}</p><select value={video.visibility} onChange={e => updateMedia(video.media_id, { visibility: e.target.value })}><option>PRIVATE</option><option>PUBLIC</option><option>QR</option></select><button type="button" className="btn btn-secondary mt-2" onClick={() => removeMedia(video.media_id)}>Delete</button><label className="btn btn-secondary ml-2 mt-2 inline-block cursor-pointer">Replace<input type="file" accept="image/*" className="hidden" onChange={e => replaceMedia(video, e.target.files?.[0] || null)} /></label></div>)}</div></section>
    </div>
    <div className={panel === 'Memories' ? 'studio-pair' : 'hidden'}>
      <form onSubmit={createMemory} className="card grid gap-4"><h2 className="font-serif text-3xl text-wine">Add Memory</h2><label>Title<input required value={memory.title || ''} onChange={e => setMemory({ ...memory, title: e.target.value })} /></label><label>Date<input type="date" value={memory.memory_date || ''} onChange={e => setMemory({ ...memory, memory_date: e.target.value })} /></label><label>Description<textarea value={memory.description || ''} onChange={e => setMemory({ ...memory, description: e.target.value })} /></label><label>Visibility<select value={memory.visibility} onChange={e => setMemory({ ...memory, visibility: e.target.value })}><option>PRIVATE</option><option>PUBLIC</option><option>QR</option></select></label><label>Attached Photo or Video (optional)<select value={memory.media_file_id || ''} onChange={e => setMemory({ ...memory, media_file_id: e.target.value || null })}><option value="">No attachment</option>{(data.photos || []).concat(data.videos || []).map((item: any) => <option key={item.media_id} value={item.media_id}>{item.title || item.mime_type}</option>)}</select></label><button>Save Memory</button></form>
      <section className="card"><h2 className="font-serif text-3xl text-wine">Memories Timeline</h2>{data.memories?.map((m: any) => <div className="mt-4 border-l-4 border-rose pl-4" key={m.id}><p className="text-sm text-rose">{m.memory_date?.slice?.(0,10)}</p><h3 className="font-serif text-xl text-wine">{m.title}</h3><p className="text-wine/70">{m.description}</p><button type="button" className="btn btn-secondary mt-2" onClick={() => editMemory(m)}>Edit</button><button type="button" className="btn btn-secondary ml-2 mt-2" onClick={() => removeMemory(m.id)}>Delete Memory</button></div>)}</section>
    </div>
    <div className={panel === 'Account' ? 'grid gap-6 lg:grid-cols-3' : 'hidden'}>
      <form onSubmit={saveAccount} className="card grid gap-4"><h2 className="font-serif text-3xl text-wine">Account Details</h2><label>Username<input required value={account.username || ''} onChange={e => setAccount({ ...account, username: e.target.value })} /></label><label>Email<input required type="email" value={account.email || ''} onChange={e => setAccount({ ...account, email: e.target.value })} /></label><button>Save Account</button></form>
      <form onSubmit={changePassword} className="card grid gap-4"><h2 className="font-serif text-3xl text-wine">Change Password</h2><label>Current Password<input required type="password" value={security.currentPassword || ''} onChange={e => setSecurity({ ...security, currentPassword: e.target.value })} /></label><label>New Password<input required type="password" minLength={8} value={security.newPassword || ''} onChange={e => setSecurity({ ...security, newPassword: e.target.value })} /></label><button>Change Password</button></form>
      <form onSubmit={changePin} className="card grid gap-4"><h2 className="font-serif text-3xl text-wine">Change Profile PIN</h2><label>Current PIN<input required type="password" inputMode="numeric" value={security.currentPin || ''} onChange={e => setSecurity({ ...security, currentPin: e.target.value })} /></label><label>New PIN<input required type="password" inputMode="numeric" minLength={4} maxLength={12} value={security.newPin || ''} onChange={e => setSecurity({ ...security, newPin: e.target.value })} /></label><button>Change PIN</button></form>
    </div>
  </section></main>;
}
