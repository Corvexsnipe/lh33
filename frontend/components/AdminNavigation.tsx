import { Brand, SignOut } from './SiteNavigation';

const sections = [
  ['overview','Overview','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
  ['qr','QR Code Management','M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM13 13h3v4h5M13 21h4M20 13h1M21 21h.1'],
  ['couples','Registered Couples','M12 21 3 12C-2 4 8 0 12 7 16 0 26 4 21 12Z'],
  ['customers','Customer Management','M12 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 20v-2a6 4 0 0 1 12 0v2M16 4a4 4 0 0 1 0 8M17 14q5 0 5 6'],
  ['preview','Profile Preview','M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
  ['sales','Sales & Activations','M4 20V9M10 20V4M16 20v-7M22 20V7'],
  ['support','Support Requests','M3 4h18v13H9l-6 4zM8 9h8m-8 4h5'],
  ['media','Media Management','M2 5h8l2 3h10v12H2z'],
  ['photos','Photo Gallery','M3 3h18v18H3zM4 17l5-5 4 4 3-3 5 5M10 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0'],
  ['videos','Videos','M2 5h13v14H2zM15 10l7-4v12l-7-4'],
  ['memories','Memories','M4 4h16v17H4zM8 2v4M16 2v4M4 9h16M9 14h5'],
  ['website','Website Management','M2 4h20v16H2zM2 10h20M8 10v10'],
  ['products','Products','M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10'],
  ['pricing','Pricing','M3 3h10l9 9-10 10-9-9zM8 7v1'],
  ['faqs','FAQs','M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17v.1'],
  ['security','Security Settings','M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6'],
  ['admins','Admin Management','M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a8 5 0 0 1 16 0v2'],
  ['audit','Admin Audit Logs','M6 4H4v17h16V4h-2M8 2h8v5H8zM8 12h8M8 16h6'],
  ['system','Database & System','M3 6a9 4 0 1 1 18 0 9 4 0 1 1-18 0M3 6v12a9 4 0 0 0 18 0V6M3 12a9 4 0 0 0 18 0']
];
const groups: Record<string,string> = { overview: 'Workspace', media: 'Library', website: 'Storefront', security: 'Settings' };

export function Icon({name}: {name: string}) {
  return <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65" fill="none" aria-hidden="true">
    <path d={sections.find(([key]) => key === name)?.[2]}/>
  </svg>;
}

type Props = {active: string; select: (key: string) => void};

export function AdminNavigation({active, select}: Props) {
  return <aside className="rail">
    <Brand/>
    <nav aria-label="Admin sections">
      {sections.map(([key, title]) => <div key={key}>
        {groups[key] && <p>{groups[key]}</p>}
        <button aria-current={key === active ? 'page' : undefined} onClick={() => select(key)}><Icon name={key}/>{title}</button>
      </div>)}
    </nav>
    <SignOut admin/>
    <select aria-label="Admin sections" value={active} onChange={e => select(e.target.value)}>
      {sections.map(([key,title]) => <option value={key} key={key}>{title}</option>)}
    </select>
  </aside>;
}

export function AdminTitle({active}: {active: string}) {
  return <div><p className="lh-kicker">Admin portal</p><h1>{sections.find(([key]) => key === active)?.[1]}</h1></div>;
}

export function Overview({data, select}: {data: any; select: Props['select']}) {
  const metrics: [string, number, string][] = [
    ['Total generated cards',data.totalGeneratedCards,'qr'],['Unactivated cards',data.unactivatedCards,'qr'],
    ['Activated cards',data.activatedCards,'qr'],['Unregistered cards',data.unregisteredCards,'qr'],
    ['Sold cards',data.soldCards,'sales'],['Registered users',data.totalRegisteredUsers,'customers'],
    ['Photos',data.totalUploadedPhotos,'photos'],['Videos',data.totalUploadedVideos,'videos'],['Memories',data.totalMemories,'memories']
  ];
  return <>
    <div className="rate-banner">
      <div><p>Card activation rate</p><strong>{data.activationRate}%</strong>
        <progress max="100" value={data.activationRate} aria-label="Activation rate"/>
        <small>{data.activatedCards} of {data.totalGeneratedCards} cards activated</small>
      </div>
      <button className="btn-secondary" onClick={() => select('qr')}><Icon name="qr"/>Manage QR codes</button>
    </div>
    <div className="metrics">{metrics.map(([label,value,key]) =>
      <button className="card" key={label} onClick={() => select(key)}>
        <span>{label}</span><strong>{value}</strong><i><Icon name={key}/></i>
      </button>)}
    </div>
    <section className="card recent">
      <h2>Recent registrations</h2>
      {!data.recentRegistrations?.length && <p>No registrations yet.</p>}
      {data.recentRegistrations?.map((row: any) => <div key={row.username}>
        <b>@{row.username}</b><span>{row.card_id}</span><time>{row.created_at?.slice(0,10)}</time>
      </div>)}
    </section>
  </>;
}
