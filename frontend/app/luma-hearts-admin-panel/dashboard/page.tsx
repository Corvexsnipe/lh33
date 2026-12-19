'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { API_URL, api, mediaThumbnailUrl, mediaUrl, token } from '../../../lib/api';
import ProfileView from '../../../components/ProfileView';

import { AdminNavigation, AdminTitle, Overview } from '../../../components/AdminNavigation';

export default function AdminDashboard() {
  const router = useRouter();
  const [active, setActive] = useState<string>('overview');
  const [data, setData] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [quantity, setQuantity] = useState(100);
  const [preview, setPreview] = useState<any>(null);
  const [detail, setDetail] = useState<any>(null);
  const [pinEnabled, setPinEnabled] = useState(true);
  const [generatedBatch, setGeneratedBatch] = useState<any[]>([]);
  const [forms, setForms] = useState<any>({});
  const request = useRef(0);
  const sectionRef = useRef(active);
  const searchable = ['qr','customers','preview','couples','media','photos','videos','memories'].includes(active);

  function selectSection(key: string) {
    if (key === active) return;
    sectionRef.current = key;
    request.current++;
    setData(null);
    setMessage('');
    setSearch('');
    setGeneratedBatch([]);
    setActive(key);
    window.scrollTo(0, 0);
  }

  async function load(section = active) {
    if (section !== sectionRef.current) return;
    const current = ++request.current;
    if (!token('admin')) return router.push('/luma-hearts-admin-panel');
    try {
      setData(null);
      const map: Record<string, string> = { overview: '/admin/overview', qr: `/admin/qrs?pageSize=5000&search=${encodeURIComponent(search)}`, couples: `/admin/couples?search=${encodeURIComponent(search)}`, customers: `/admin/couples?search=${encodeURIComponent(search)}`, preview: `/admin/couples?search=${encodeURIComponent(search)}`, media: `/admin/media?search=${encodeURIComponent(search)}`, photos: `/admin/media?type=PHOTO&search=${encodeURIComponent(search)}`, videos: `/admin/media?type=VIDEO&search=${encodeURIComponent(search)}`, memories: `/admin/memories?search=${encodeURIComponent(search)}`, sales: '/admin/sales-activations', support: '/admin/support', website: '/admin/website-settings', products: '/admin/products', pricing: '/admin/products', faqs: '/admin/faqs', security: '/admin/security-settings', admins: '/admin/admins', audit: '/admin/audit-logs', system: '/admin/system' };
      let result = await api(map[section] || '/admin/overview', {}, 'admin');
      if (section === 'qr') {
        const designs = await api('/admin/card-designs', {}, 'admin');
        result = { ...result, designs };
      }
      if (section === 'sales') {
        const orders = await api('/admin/orders', {}, 'admin');
        result = { activations: result, orders };
      }
      if (section === 'website') {
        const [pages, testimonials] = await Promise.all([api('/admin/content-pages', {}, 'admin'), api('/admin/testimonials', {}, 'admin')]);
        result = { ...result, pages, testimonials };
      }
      if (current !== request.current) return;
      setData(result);
      if (section === 'security') setPinEnabled(Boolean(result.qrPinProtection));
    } catch (error: any) { if (current !== request.current) return; setMessage(error.message); if (/Authentication|Invalid/.test(error.message)) router.push('/luma-hearts-admin-panel'); }
  }
  useEffect(() => { load(active); }, [active]);

  async function generateQrs(e: FormEvent) {
    e.preventDefault(); setMessage('');
    try { const result = await api('/admin/qrs/generate', { method: 'POST', body: JSON.stringify({ quantity }) }, 'admin'); setGeneratedBatch(result.cards || []); setMessage(`Generated ${result.created} QR codes`); load('qr'); } catch (err: any) { setMessage(err.message); }
  }
  async function unregister(id: number) {
    if (!confirm('UNREGISTER THIS QR? Previous access will be revoked and customer data will remain isolated.')) return;
    try { await api(`/admin/qrs/${id}/unregister`, { method: 'POST' }, 'admin'); setMessage('QR unregistered and available for reuse'); load(active); } catch (err: any) { setMessage(err.message); }
  }
  async function openPreview(userId: string) {
    try { setPreview(await api(`/admin/customers/${userId}/profile-preview`, {}, 'admin')); } catch (err: any) { setMessage(err.message); }
  }
  async function openDetails(userId: string) {
    try { setDetail(await api(`/admin/customers/${userId}`, {}, 'admin')); } catch (err: any) { setMessage(err.message); }
  }
  async function customerAction(userId: string, action: 'status' | 'reset-pin' | 'reset-password', value?: string) {
    try {
      const path = action === 'status' ? `/admin/customers/${userId}/status` : `/admin/customers/${userId}/${action}`;
      const result = await api(path, { method: action === 'status' ? 'PATCH' : 'POST', body: action === 'status' ? JSON.stringify({ status: value }) : undefined }, 'admin');
      if (result.temporaryPin) setMessage(`Temporary PIN: ${result.temporaryPin}`);
      else if (result.temporaryPassword) setMessage(`Temporary password: ${result.temporaryPassword}`);
      else setMessage('Customer account updated');
      openDetails(userId); load(active);
    } catch (err: any) { setMessage(err.message); }
  }
  async function saveDesign(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/admin/card-designs', { method: 'POST', body: JSON.stringify({ name: forms.designName || 'LUMA HEARTS Default', primaryColor: forms.primaryColor || '#5f1d2e', accentColor: forms.accentColor || '#c94f6d', backgroundColor: forms.backgroundColor || '#fff8f3', message: forms.cardMessage || 'One Story. Two Hearts. Endless Memories.', active: true }) }, 'admin');
      setMessage('Card design saved and activated'); load('qr');
    } catch (err: any) { setMessage(err.message); }
  }
  async function saveSecurity() {
    await api('/admin/security-settings', { method: 'PUT', body: JSON.stringify({ qrPinProtection: pinEnabled }) }, 'admin'); setMessage('Security setting saved');
  }
  async function saveAdmin(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/admin/admins', { method: 'POST', body: JSON.stringify({ username: forms.adminUsername, email: forms.adminEmail || undefined, password: forms.adminPassword, role: forms.adminRole || 'ADMIN' }) }, 'admin');
      setForms({ ...forms, adminUsername: '', adminEmail: '', adminPassword: '' }); setMessage('Admin account created'); load('admins');
    } catch (err: any) { setMessage(err.message); }
  }
  async function adminAction(id: string, action: 'status' | 'reset-password', value?: string) {
    try {
      const result = await api(`/admin/admins/${id}/${action}`, { method: action === 'status' ? 'PATCH' : 'POST', body: action === 'status' ? JSON.stringify({ status: value }) : undefined }, 'admin');
      setMessage(result.temporaryPassword ? `Temporary admin password: ${result.temporaryPassword}` : 'Admin account updated'); load('admins');
    } catch (err: any) { setMessage(err.message); }
  }
  async function saveWebsite(e: FormEvent) {
    e.preventDefault();
    await api('/admin/website-settings/homepage', { method: 'PUT', body: JSON.stringify({ value: { heading: forms.heading, subheading: forms.subheading } }) }, 'admin');
    setMessage('Homepage content saved'); load('website');
  }
  async function saveContact(e: FormEvent) {
    e.preventDefault();
    await api('/admin/website-settings/contact', { method: 'PUT', body: JSON.stringify({ value: { email: forms.contactEmail || '', phone: forms.contactPhone || '', address: forms.contactAddress || '' } }) }, 'admin');
    setMessage('Contact information saved'); load('website');
  }
  async function savePage(e: FormEvent) {
    e.preventDefault();
    await api(`/admin/content-pages/${forms.pageSlug}`, { method: 'PUT', body: JSON.stringify({ title: forms.pageTitle, content: forms.pageContent, published: true }) }, 'admin');
    setMessage('Website page saved'); load('website');
  }
  async function saveTestimonial(e: FormEvent) {
    e.preventDefault();
    await api('/admin/testimonials', { method: 'POST', body: JSON.stringify({ customer_name: forms.testimonialName, quote: forms.testimonialQuote, rating: forms.testimonialRating ? Number(forms.testimonialRating) : null, sort_order: 0, published: true }) }, 'admin');
    setMessage('Testimonial added'); load('website');
  }
  async function saveFaq(e: FormEvent) {
    e.preventDefault(); await api('/admin/faqs', { method: 'POST', body: JSON.stringify({ question: forms.question, answer: forms.answer, sort_order: Number(forms.sort_order || 0), published: true }) }, 'admin'); setForms({ ...forms, question: '', answer: '' }); load('faqs');
  }
  async function saveProduct(e: FormEvent) {
    e.preventDefault(); await api('/admin/products', { method: 'POST', body: JSON.stringify({ name: forms.name, description: forms.description, price: Number(forms.price || 0), currency: forms.currency || 'USD', sort_order: Number(forms.sort_order || 0), active: true }) }, 'admin'); setForms({ ...forms, name: '', description: '', price: '' }); load(active);
  }
  async function downloadFile(path: string, filename: string, open = false) {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api'}${path}`, { headers: { Authorization: `Bearer ${token('admin')}` } });
    if (!response.ok) return setMessage('Download failed');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    if (open) window.open(url, '_blank');
    else { const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); }
  }
  async function mediaSrc(id: string) { return mediaUrl(id, 'admin'); }

  if (preview) return <div><div className="sticky top-0 z-40 bg-cream p-3 flex flex-wrap gap-3 items-center"><button className="btn btn-secondary" onClick={() => setPreview(null)}>Back to Admin Dashboard</button><span className="font-semibold text-wine">Read-only admin profile preview</span></div><ProfileView data={preview} admin /></div>;

  return <main className="office">
    <AdminNavigation active={active} select={selectSection}/>
    <section className="desk">
      <header className="desk-title">
        <AdminTitle active={active}/>
        {searchable && <form onSubmit={e => { e.preventDefault(); setGeneratedBatch([]); load(); }}>
          <input type="search" aria-label="Search records" placeholder={active === 'qr' ? 'Card ID, username or email' : 'Search records'} value={search} onChange={e => setSearch(e.target.value)}/>
          <button className="btn-secondary">Search</button>
        </form>}
      </header>
      {message && <p className="notice mb-4" role="status">{message}</p>}
      {active === 'overview' && (data ? <Overview data={data} select={selectSection}/> : !message && <p role="status">Loading overview…</p>)}
      {active === 'qr' && <div className="grid gap-5">
        <form onSubmit={generateQrs} className="card qr-tools">
          <label>Quantity<input type="number" min="1" max="5000" value={quantity} onChange={e => setQuantity(Number(e.target.value))} /></label>
          <button>Generate QR Codes</button>
          <button type="button" className="btn-secondary" onClick={() => downloadFile('/admin/qrs.zip','luma-hearts-qr-codes.zip')}>Download ZIP</button>
          <button type="button" className="btn-secondary" onClick={() => downloadFile('/admin/qrs/export','luma-hearts-card-ids.csv')}>Export Card IDs</button>
          <button type="button" className="btn-secondary" onClick={() => downloadFile('/admin/qrs/print-sheet','print-sheet.html', true)}>Printable Sheet</button>
        </form>
        <details className="card design">
          <summary>Couple Card Design</summary>
          <form onSubmit={saveDesign} className="grid gap-4 mt-5">
            <div className="grid gap-4 md:grid-cols-4">
              <label>Design Name<input placeholder="LUMA HEARTS Default" onChange={e => setForms({ ...forms, designName: e.target.value })} /></label>
              <label>Primary<input type="color" defaultValue="#5f1d2e" onChange={e => setForms({ ...forms, primaryColor: e.target.value })} /></label>
              <label>Accent<input type="color" defaultValue="#c94f6d" onChange={e => setForms({ ...forms, accentColor: e.target.value })} /></label>
              <label>Background<input type="color" defaultValue="#fff8f3" onChange={e => setForms({ ...forms, backgroundColor: e.target.value })} /></label>
            </div>
            <label>Romantic Message<input placeholder="One Story. Two Hearts. Endless Memories." onChange={e => setForms({ ...forms, cardMessage: e.target.value })} /></label>
            <button className="w-fit">Save &amp; Activate Design</button>
            <p className="text-sm text-wine/60">Saved designs: {data?.designs?.length || 0}. Use Print Card on any QR row for a print-ready front/back layout.</p>
          </form>
        </details>
        {!!generatedBatch.length && <button className="btn-secondary w-fit" onClick={() => setGeneratedBatch([])}>Back to card list</button>}
        {data || generatedBatch.length ? <GeneratedQrList rows={generatedBatch.length ? generatedBatch : data.rows} batch={generatedBatch.length > 0} downloadFile={downloadFile} /> : !message && <p role="status">Loading cards…</p>}
        <h2 id="details" className="desk-heading">Card details &amp; printing</h2>
        <QrTable rows={data?.rows || []} unregister={unregister} downloadFile={downloadFile} />
      </div>}
      {['couples','customers','preview'].includes(active) && <CoupleTable rows={data?.rows || []} preview={openPreview} unregister={unregister} details={openDetails} action={customerAction} />}
      {['media','photos','videos'].includes(active) && <MediaGrid rows={data?.rows || []} />}
      {active === 'memories' && <SimpleTable rows={data || []} />}
      {active === 'sales' && <div className="grid gap-6"><div><h3 className="mb-3 font-serif text-2xl">Orders</h3><SimpleTable rows={data?.orders || []} /></div><div><h3 className="mb-3 font-serif text-2xl">Activation History</h3><SimpleTable rows={data?.activations || []} /></div></div>}
      {active === 'support' && <SimpleTable rows={data || []} />}
      {active === 'website' && <div className="grid gap-6 xl:grid-cols-2">
        <form onSubmit={saveWebsite} className="card grid gap-4"><h3 className="font-serif text-2xl">Homepage Content</h3><label>Heading<input value={forms.heading ?? data?.homepage?.heading ?? ''} onChange={e => setForms({ ...forms, heading: e.target.value })} /></label><label>Subheading<textarea value={forms.subheading ?? data?.homepage?.subheading ?? ''} onChange={e => setForms({ ...forms, subheading: e.target.value })} /></label><button>Save Homepage</button></form>
        <form onSubmit={saveContact} className="card grid gap-4"><h3 className="font-serif text-2xl">Contact Information</h3><label>Email<input type="email" value={forms.contactEmail ?? data?.contact?.email ?? ''} onChange={e => setForms({ ...forms, contactEmail: e.target.value })} /></label><label>Phone<input value={forms.contactPhone ?? data?.contact?.phone ?? ''} onChange={e => setForms({ ...forms, contactPhone: e.target.value })} /></label><label>Address<textarea value={forms.contactAddress ?? data?.contact?.address ?? ''} onChange={e => setForms({ ...forms, contactAddress: e.target.value })} /></label><button>Save Contact Information</button></form>
        <form onSubmit={savePage} className="card grid gap-4"><h3 className="font-serif text-2xl">Website Page Content</h3><label>Page<select required value={forms.pageSlug || ''} onChange={e => setForms({ ...forms, pageSlug: e.target.value })}><option value="">Choose page</option>{['about-us','our-couple-cards','how-it-works','features','pricing','contact-us','faq'].map(slug => <option key={slug} value={slug}>{slug}</option>)}</select></label><label>Title<input required value={forms.pageTitle || ''} onChange={e => setForms({ ...forms, pageTitle: e.target.value })} /></label><label>Content<textarea required rows={6} value={forms.pageContent || ''} onChange={e => setForms({ ...forms, pageContent: e.target.value })} /></label><button>Save Page Content</button><div className="max-h-48 overflow-auto"><SimpleTable rows={data?.pages || []} /></div></form>
        <form onSubmit={saveTestimonial} className="card grid gap-4"><h3 className="font-serif text-2xl">Genuine Testimonials</h3><label>Customer Name<input required value={forms.testimonialName || ''} onChange={e => setForms({ ...forms, testimonialName: e.target.value })} /></label><label>Quote<textarea required value={forms.testimonialQuote || ''} onChange={e => setForms({ ...forms, testimonialQuote: e.target.value })} /></label><label>Rating (optional)<input type="number" min="1" max="5" value={forms.testimonialRating || ''} onChange={e => setForms({ ...forms, testimonialRating: e.target.value })} /></label><button>Add Testimonial</button><div className="max-h-48 overflow-auto"><SimpleTable rows={data?.testimonials || []} /></div></form>
      </div>}
      {['products','pricing'].includes(active) && <div className="grid gap-6"><form onSubmit={saveProduct} className="card grid max-w-2xl gap-4"><h3 className="font-serif text-2xl">Add Product / Price</h3><label>Name<input required onChange={e => setForms({ ...forms, name: e.target.value })} /></label><label>Description<textarea onChange={e => setForms({ ...forms, description: e.target.value })} /></label><div className="grid grid-cols-2 gap-4"><label>Price<input required type="number" step="0.01" onChange={e => setForms({ ...forms, price: e.target.value })} /></label><label>Currency<input maxLength={3} defaultValue="USD" onChange={e => setForms({ ...forms, currency: e.target.value.toUpperCase() })} /></label></div><button>Add Product</button></form><SimpleTable rows={data || []} /></div>}
      {active === 'faqs' && <div className="grid gap-6"><form onSubmit={saveFaq} className="card grid max-w-2xl gap-4"><h3 className="font-serif text-2xl">Add FAQ</h3><label>Question<input required onChange={e => setForms({ ...forms, question: e.target.value })} /></label><label>Answer<textarea required onChange={e => setForms({ ...forms, answer: e.target.value })} /></label><button>Add FAQ</button></form><SimpleTable rows={data || []} /></div>}
      {active === 'security' && <div className="card max-w-xl"><h3 className="font-serif text-2xl">QR PIN Protection</h3><p className="mt-2 text-wine/70">Controls QR scan access only. Direct website profile URLs always require a PIN and cannot be disabled.</p><label className="mt-5 flex items-center gap-3"><input className="!w-5" type="checkbox" checked={pinEnabled} onChange={e => setPinEnabled(e.target.checked)} /> PIN required when scanning activated QR cards</label><button className="mt-5" onClick={saveSecurity}>Save Security Setting</button></div>}
      {active === 'admins' && <div className="grid gap-6"><form onSubmit={saveAdmin} className="card grid max-w-2xl gap-4"><h3 className="font-serif text-2xl">Create Admin Account</h3><label>Username<input required value={forms.adminUsername || ''} onChange={e => setForms({ ...forms, adminUsername: e.target.value })} /></label><label>Email<input type="email" value={forms.adminEmail || ''} onChange={e => setForms({ ...forms, adminEmail: e.target.value })} /></label><label>Temporary Password<input required type="password" minLength={12} value={forms.adminPassword || ''} onChange={e => setForms({ ...forms, adminPassword: e.target.value })} /></label><label>Role<select value={forms.adminRole || 'ADMIN'} onChange={e => setForms({ ...forms, adminRole: e.target.value })}><option value="ADMIN">ADMIN</option><option value="OWNER">OWNER</option></select></label><button>Create Admin</button></form><div className="card overflow-auto"><table className="w-full min-w-[760px] text-sm"><thead><tr><th>Username</th><th>Email</th><th>Role</th><th>Status</th><th>Last Login</th><th>Actions</th></tr></thead><tbody>{(Array.isArray(data) ? data : []).map((row: any) => <tr key={row.id}><td>{row.username}</td><td>{row.email}</td><td>{row.role}</td><td>{row.status}</td><td>{row.last_login_at ? new Date(row.last_login_at).toLocaleString() : 'Never'}</td><td><div className="flex gap-2"><button className="btn-secondary" type="button" onClick={() => adminAction(row.id, 'status', row.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}>{row.status === 'ACTIVE' ? 'Suspend' : 'Activate'}</button><button className="btn-secondary" type="button" onClick={() => adminAction(row.id, 'reset-password')}>Reset Password</button></div></td></tr>)}</tbody></table></div></div>}
      {active === 'audit' && <SimpleTable rows={data || []} />}
      {active === 'system' && data && <div className="grid gap-5"><div className="card"><p><strong>Database:</strong> {data.database?.db}</p><p><strong>Version:</strong> {data.database?.version}</p></div><SimpleTable rows={data.tables || []} /></div>}
      {detail && <CustomerDetail detail={detail} close={() => setDetail(null)} action={customerAction} />}
    </section>
  </main>;
}

function QrImage({ id, label }: { id: number | string; label: string }) {
  const [src, setSrc] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let objectUrl = '';
    let active = true;
    async function loadImage() {
      const auth = token('admin');
      if (!auth || !id) return;
      const response = await fetch(`${API_URL}/admin/qrs/${id}/image`, { headers: { Authorization: `Bearer ${auth}` } }).catch(() => null);
      if (!response?.ok || !active) return;
      const blob = await response.blob();
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setSrc(objectUrl);
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      loadImage();
    }, {rootMargin: '500px'});
    if (box.current) observer.observe(box.current);
    return () => { active = false; observer.disconnect(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [id]);
  return <div ref={box} className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-rose/10 bg-white p-1">{src ? <img src={src} alt={`QR code ${label}`} className="h-full w-full object-contain" /> : <span className="text-xs text-wine/40">QR</span>}</div>;
}

function qrViewTarget(row: any) {
  const cardUrl = row.url || `/card/${row.token}`;
  if (row.status === 'ACTIVATED' && row.profile_username) {
    const base = cardUrl.startsWith('http') ? cardUrl.split('/card/')[0] : '';
    return `${base}/profile/${encodeURIComponent(row.profile_username)}`;
  }
  return cardUrl;
}

function GeneratedQrList({ rows, batch, downloadFile }: any) {
  const [feedback, setFeedback] = useState({url: '', text: ''});
  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(new URL(url, window.location.origin).href);
      setFeedback({url, text: 'Copied'});
    } catch { setFeedback({url, text: 'Copy failed'}); }
  }
  if (!rows?.length) return <section className="card"><h3 className="font-serif text-2xl">Generated QR Codes</h3><p className="mt-3 text-wine/60">No generated QR codes yet.</p></section>;
  return <section className="card">
    <div className="flex flex-wrap justify-between gap-2 items-center">
      <div><h3>Generated QR Codes</h3><p className="text-sm text-wine/70">{batch ? 'Latest batch · ' : ''}{rows.length} cards</p></div>
      <a href="#details" className="lh-text">Card details &amp; printing ↓</a>
    </div>
    <div className="qr-list" role="region" aria-label="Generated QR Codes" tabIndex={0}>{rows.map((row: any, index: number) => {
      const url = row.url || `/card/${row.token}`;
      return <div className="qr-entry" key={row.id || row.cardId || row.card_id}>
        <div className="flex min-w-0 items-center gap-3"><QrImage id={row.id} label={row.cardId || row.card_id} /><div className="min-w-0"><p className="font-bold text-wine">{index + 1}. {row.cardId || row.card_id}</p><p className="break-all text-xs text-wine/55">{url}</p></div></div>
        <div className="qr-buttons">
          <span data-status={row.status}>{row.status || 'UNUSED'}</span>
          <a className="btn btn-secondary" href={qrViewTarget(row)} target="_blank" rel="noopener noreferrer">View Profile</a>
          <button type="button" onClick={() => downloadFile(`/admin/qrs/${row.id}/image`, `${row.cardId || row.card_id}-qr.png`)}>Download QR</button>
          <button type="button" className="btn-secondary" onClick={() => copyLink(url)} aria-live="polite">{feedback.url === url ? feedback.text : 'Copy Link'}</button>
        </div>
      </div>;
    })}</div>
  </section>;
}

function QrTable({ rows, unregister, downloadFile }: any) {
  return <div className="card overflow-auto"><table className="table w-full min-w-[950px]"><thead><tr><th>Card ID</th><th>Status</th><th>Customer</th><th>Email</th><th>Registered</th><th>Activated</th><th>Actions</th></tr></thead><tbody>{rows.map((row: any) => <tr key={row.id}><td className="font-bold">{row.card_id}</td><td>{row.status}</td><td>{row.username || '-'}</td><td>{row.email || '-'}</td><td>{row.registered_at?.slice?.(0,10) || '-'}</td><td>{row.activated_at?.slice?.(0,10) || '-'}</td><td className="space-x-2"><button className="btn btn-secondary !px-3 !py-1" onClick={() => window.open(qrViewTarget(row), '_blank')}>View Profile</button><button className="btn btn-secondary !px-3 !py-1" onClick={() => downloadFile(`/admin/qrs/${row.id}/print-card`, `${row.card_id}-print.html`, true)}>Print Card</button>{row.status === 'ACTIVATED' && <button className="btn btn-secondary !px-3 !py-1" onClick={() => unregister(row.id)}>UNREGISTER THIS QR</button>}</td></tr>)}</tbody></table></div>;
}

function CoupleTable({ rows, preview, unregister, details }: any) {
  return <div className="card overflow-auto"><table className="table w-full min-w-[1100px]"><thead><tr><th>Card ID</th><th>Partner One</th><th>Partner Two</th><th>Username</th><th>Email</th><th>Registration</th><th>Activation</th><th>QR Status</th><th>Account</th><th>Actions</th></tr></thead><tbody>{rows.map((row: any) => <tr key={row.user_id}><td className="font-bold">{row.card_id}</td><td>{row.partner_one_name}</td><td>{row.partner_two_name}</td><td>{row.username}</td><td>{row.email}</td><td>{row.registered_at?.slice?.(0,10) || '-'}</td><td>{row.activated_at?.slice?.(0,10) || '-'}</td><td>{row.qr_status}</td><td>{row.account_status}</td><td className="space-x-2"><button className="btn btn-secondary !px-3 !py-1" onClick={() => details(row.user_id)}>VIEW DETAILS</button><button className="btn btn-secondary !px-3 !py-1" onClick={() => preview(row.user_id)}>PREVIEW PROFILE</button>{row.qr_status === 'ACTIVATED' && <button className="btn btn-secondary !px-3 !py-1" onClick={() => unregister(row.qr_id)}>Unregister</button>}</td></tr>)}</tbody></table></div>;
}

function CustomerDetail({ detail, close, action }: any) {
  const { user, profile, qr, media, memories, settings } = detail;
  return <div className="fixed inset-0 z-50 overflow-y-auto bg-wine/60 p-4 backdrop-blur-sm">
    <div className="mx-auto my-8 max-w-5xl rounded-3xl bg-cream p-6 shadow-romantic">
      <div className="flex items-start justify-between gap-4"><div><p className="font-semibold text-rose">Customer Management</p><h3 className="font-serif text-3xl text-wine">{profile?.partner_one_name} & {profile?.partner_two_name}</h3><p className="text-wine/60">@{user?.username} • {user?.email}</p></div><button className="btn btn-secondary" onClick={close}>Close</button></div>
      <div className="mt-5 flex flex-wrap gap-2">
        <button className="btn btn-secondary" onClick={() => action(user.id, 'status', user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE')}>{user.status === 'ACTIVE' ? 'Suspend Account' : 'Activate Account'}</button>
        <button className="btn btn-secondary" onClick={() => action(user.id, 'reset-pin')}>Reset PIN</button>
        <button className="btn btn-secondary" onClick={() => action(user.id, 'reset-password')}>Reset Password</button>
      </div>
      <div className="mt-6 grid gap-5 lg:grid-cols-2">
        <section className="card !shadow-none"><h4 className="font-serif text-2xl">Account</h4><dl className="mt-3 grid grid-cols-2 gap-2 text-sm"><dt>Account ID</dt><dd className="break-all">{user?.id}</dd><dt>Status</dt><dd>{user?.status}</dd><dt>Created</dt><dd>{user?.created_at?.slice?.(0,10)}</dd><dt>Last Login</dt><dd>{user?.last_login_at?.slice?.(0,10) || '-'}</dd><dt>Card</dt><dd>{qr?.card_id || '-'}</dd><dt>QR Status</dt><dd>{qr?.status || '-'}</dd></dl></section>
        <section className="card !shadow-none"><h4 className="font-serif text-2xl">Couple Profile</h4><dl className="mt-3 grid grid-cols-2 gap-2 text-sm"><dt>Username</dt><dd>{profile?.username}</dd><dt>First Meeting</dt><dd>{profile?.first_meeting_date?.slice?.(0,10) || '-'}</dd><dt>Anniversary</dt><dd>{profile?.anniversary_date?.slice?.(0,10) || '-'}</dd><dt>Theme</dt><dd>{profile?.theme}</dd><dt>Membership</dt><dd>{profile?.membership}</dd><dt>Visibility</dt><dd>{profile?.visibility}</dd></dl><p className="mt-3 text-sm text-wine/70">{profile?.romantic_introduction || 'No romantic introduction.'}</p></section>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className="card !shadow-none"><h4 className="font-serif text-2xl">Photos & Videos ({media?.length || 0})</h4><div className="mt-3 max-h-72 overflow-auto"><SimpleTable rows={media || []} /></div></section>
        <section className="card !shadow-none"><h4 className="font-serif text-2xl">Memories ({memories?.length || 0})</h4><div className="mt-3 max-h-72 overflow-auto"><SimpleTable rows={memories || []} /></div></section>
      </div>
      <section className="card mt-5 !shadow-none"><h4 className="font-serif text-2xl">User Settings</h4><pre className="mt-3 overflow-auto text-xs">{JSON.stringify(settings || {}, null, 2)}</pre></section>
    </div>
  </div>;
}

function MediaGrid({ rows }: any) {
  const [urls, setUrls] = useState<Record<string,string>>({});
  useEffect(() => { Promise.all(rows.map(async (row: any) => [row.id, row.mime_type?.startsWith('video/') ? await mediaUrl(row.id, 'admin').catch(() => '') : await mediaThumbnailUrl(row.id, 'admin').catch(() => '')])).then(entries => setUrls(Object.fromEntries(entries))); }, [JSON.stringify(rows.map((r:any)=>r.id))]);
  return <div className="grid gap-5 md:grid-cols-3 xl:grid-cols-4">{rows.map((row: any) => <div className="card !p-3" key={row.id}>{row.mime_type?.startsWith('video/') ? <video controls src={urls[row.id]} className="aspect-video w-full rounded-xl bg-black" /> : <img src={urls[row.id]} className="aspect-square w-full rounded-xl object-cover" />}<div className="mt-3 text-sm"><strong>{row.original_filename}</strong><p>{row.category} • {row.visibility}</p><p>{row.partner_one_name} & {row.partner_two_name}</p><p>{row.username} • {row.card_id || 'No active card'}</p></div></div>)}</div>;
}

function SimpleTable({ rows }: { rows: any[] }) {
  if (!rows.length) return <div className="card">No records yet.</div>;
  const keys = Array.from(new Set(rows.flatMap(row => Object.keys(row)))).slice(0, 12);
  return <div className="card overflow-auto"><table className="table w-full min-w-[900px]"><thead><tr>{keys.map(key => <th key={key}>{key}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.id || index}>{keys.map(key => <td key={key}>{typeof row[key] === 'object' && row[key] !== null ? JSON.stringify(row[key]) : String(row[key] ?? '-')}</td>)}</tr>)}</tbody></table></div>;
}
