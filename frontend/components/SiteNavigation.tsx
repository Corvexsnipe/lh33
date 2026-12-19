'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import { HeartMark } from './CoupleCard';
import { api } from '../lib/api';

const pages = [
  ['/', 'Home'], ['/our-couple-cards', 'Couple Cards'], ['/how-it-works', 'How It Works'],
  ['/features', 'Features'], ['/pricing', 'Pricing'], ['/faq', 'FAQ']
];
const more = [['/about-us', 'About Us'], ['/contact-us', 'Contact Us']];

export function Brand() {
  return <Link href="/" className="lh-brand"><HeartMark />LUMA HEARTS</Link>;
}

export function SignOut({admin = false}: {admin?: boolean}) {
  async function logout() {
    await api('/auth/logout', {method: 'POST'}, admin ? 'admin' : 'user').catch(() => null);
    localStorage.removeItem(admin ? 'luma_admin_token' : 'luma_token');
    window.location.replace(admin ? '/luma-hearts-admin-panel' : '/login');
  }
  return <button type="button" onClick={logout} className="sign-out">Sign out
    <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/></svg>
  </button>;
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const path = usePathname();
  if (path === '/luma-hearts-admin-panel/dashboard') return null;
  if (path === '/dashboard') return <header className="lh-header"><nav className="lh-wrap"><Brand/><SignOut/></nav></header>;
  return (
    <header className="lh-header" onKeyDown={e => {
      if (open && e.key === 'Escape') { setOpen(false); menu.current?.focus(); }
    }} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <nav className="lh-wrap" aria-label="Main" onClick={e => {
        if ((e.target as Element).closest('a')) setOpen(false);
      }}>
        <Brand />
        <button type="button" ref={menu} className="lh-menu" aria-expanded={open} aria-controls="lh-links"
          aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
          <svg width="25" height="25" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d={open ? 'M5 5l14 14M5 19 19 5' : 'M2 6h20M2 12h20M2 18h20'}/>
          </svg>
        </button>
        <div className="lh-links" id="lh-links" data-open={open}>
          {[...pages, ...more, ['/login', 'Login']].map(([href, label], i) =>
            <Link key={href}
              href={path === '/' && ['/how-it-works', '/pricing', '/faq'].includes(href) ? `#${href.slice(1)}` : href}
              aria-current={path === href ? 'page' : undefined}
              className={i >= pages.length ? 'lh-mobile' : ''}>{label}</Link>)}
        </div>
        <div className="lh-account">
          <Link href="/login">Login</Link>
          <Link href="/order-now" className="lh-primary">
            <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h16l1 14H3L4 7Z"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>
            </svg>
            Order Now
          </Link>
        </div>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  const path = usePathname();
  if (path === '/dashboard' || path === '/luma-hearts-admin-panel/dashboard') return null;
  return (
    <footer className="lh-footer">
      <div className="lh-wrap">
        <div><Brand /><p>Every Love Story Deserves a Place.</p></div>
        <nav aria-label="Footer">
          {[...more, ...pages.slice(1)].map(([href, label]) => <Link key={href} href={href}>{label}</Link>)}
        </nav>
      </div>
    </footer>
  );
}
