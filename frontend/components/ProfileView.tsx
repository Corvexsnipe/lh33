'use client';

import { useEffect, useState } from 'react';
import { API_URL, mediaUrl } from '../lib/api';
import { HeartMark } from './CoupleCard';

function MediaImage({ id, className, admin = false, accessToken = '' }: { id?: string; className?: string; admin?: boolean; accessToken?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!id) return;
    if (!admin) setSrc(`${API_URL}/media/${id}/file${accessToken ? `?profile_token=${encodeURIComponent(accessToken)}` : ''}`);
    else mediaUrl(id, 'admin').then(setSrc).catch(() => null);
  }, [id, admin, accessToken]);
  if (!id || !src) return <div className={`${className} flex items-center justify-center bg-blush/40 text-rose`}>♥</div>;
  return <img src={src} alt="LUMA HEARTS memory" className={className} onError={() => setSrc('')} />;
}

export default function ProfileView({ data, admin = false }: { data: any; admin?: boolean }) {
  const profile = data?.profile;
  if (!profile) return null;
  const anniversary = profile.anniversary_date ? (() => {
    const original = new Date(profile.anniversary_date);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let next = new Date(now.getFullYear(), original.getMonth(), original.getDate());
    if (next < today) next = new Date(now.getFullYear() + 1, original.getMonth(), original.getDate());
    return Math.ceil((next.getTime() - today.getTime()) / 86400000);
  })() : null;
  return <main className="album">
    <div className="album-cover">{profile.cover_image_media_id && <MediaImage admin={admin} accessToken={data.mediaAccessToken || ''} id={profile.cover_image_media_id} className="h-full w-full object-cover" />}</div>
    <section className="lh-wrap">
    <header className="album-title">
      <div className="portrait">{profile.profile_picture_media_id ?
        <MediaImage admin={admin} accessToken={data.mediaAccessToken || ''} id={profile.profile_picture_media_id} className="h-full w-full object-cover" /> : <HeartMark/>}</div>
      <p className="lh-kicker">Lifetime membership</p>
      <h1>{profile.partner_one_name} <em>&amp;</em> {profile.partner_two_name}</h1>
      <p>@{profile.username} · Card {profile.card_id || 'Private'}</p>
      {anniversary !== null && <div className="countdown"><HeartMark/>{anniversary === 0 ? 'Our anniversary is today' : `${anniversary} ${anniversary === 1 ? 'day' : 'days'} until our anniversary`}</div>}
      {profile.welcome_message && <p className="greeting">{profile.welcome_message}</p>}
      {profile.romantic_introduction && <p className="intro-note">{profile.romantic_introduction}</p>}
    </header>
    {profile.love_story && <article className="letter"><h2>Our Love Story</h2><p>{profile.love_story}</p></article>}
    <div className="mt-10 grid gap-8 lg:grid-cols-2">
      <section className="card"><h2 className="font-serif text-3xl text-wine">Photo Gallery</h2><div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3">{data.photos?.map((photo: any) => <div key={photo.id} className="overflow-hidden rounded-2xl bg-blush/30"><MediaImage admin={admin} accessToken={data.mediaAccessToken || ''} id={photo.media_id} className="aspect-square w-full object-cover" /><p className="p-2 text-xs text-wine/70">{photo.title || 'Memory'}</p></div>)}</div>{!data.photos?.length && <p className="mt-4 text-wine/60">No visible photos yet.</p>}</section>
      <section className="card"><h2 className="font-serif text-3xl text-wine">Videos</h2><div className="mt-5 space-y-4">{data.videos?.map((video: any) => <Video key={video.id} id={video.media_id} title={video.title} admin={admin} accessToken={data.mediaAccessToken || ''} />)}</div>{!data.videos?.length && <p className="mt-4 text-wine/60">No visible videos yet.</p>}</section>
    </div>
    <section className="card mt-8"><h2 className="font-serif text-3xl text-wine">Memories Timeline</h2><div className="mt-6 space-y-5">{data.memories?.map((memory: any) => <div className="border-l-4 border-rose pl-5" key={memory.id}><p className="text-sm font-semibold text-rose">{memory.memory_date?.slice?.(0,10) || 'Special moment'}</p><h3 className="font-serif text-2xl text-wine">{memory.title}</h3><p className="mt-2 whitespace-pre-line text-wine/70">{memory.description}</p>{memory.media_file_id && memory.media_mime_type?.startsWith('image/') && <MediaImage admin={admin} accessToken={data.mediaAccessToken || ''} id={memory.media_file_id} className="mt-4 max-h-96 rounded-2xl object-cover" />}{memory.media_file_id && memory.media_mime_type?.startsWith('video/') && <Video id={memory.media_file_id} title="Attached memory video" admin={admin} accessToken={data.mediaAccessToken || ''} />}</div>)}</div>{!data.memories?.length && <p className="mt-4 text-wine/60">No visible memories yet.</p>}</section>
  </section></main>;
}

function Video({ id, title, admin, accessToken = '' }: { id: string; title?: string; admin: boolean; accessToken?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!admin) setSrc(`${API_URL}/media/${id}/file${accessToken ? `?profile_token=${encodeURIComponent(accessToken)}` : ''}`);
    else mediaUrl(id, 'admin').then(setSrc).catch(() => null);
  }, [id, admin, accessToken]);
  return <div><p className="mb-2 font-semibold text-wine">{title || 'Video memory'}</p>{src && <video className="w-full rounded-2xl bg-black" src={src} controls playsInline />}</div>;
}
