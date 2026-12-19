'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import CoupleCard from './CoupleCard';

type Site = {
  settings: {
    homepage?: { heading?: string; subheading?: string };
    contact?: { email?: string; phone?: string; address?: string };
  };
  testimonials: { id: number; quote: string; customer_name: string; rating?: number }[];
  products: { id: number; name: string; description: string; price: string; currency: string }[];
  faqs: { id: number; question: string; answer: string }[];
};

const heading = 'Your Love Story, Preserved Forever.';
export const steps = [
  ['Scan your card', 'Open your phone camera and scan the QR code on your Couple Card. Each card has its own link.'],
  ['Create your profile', 'Add both your names, a favorite photo and your special dates. Choose a PIN to protect your profile.'],
  ['Keep adding memories', 'Build a timeline with photos, videos and notes. Scan your card again whenever you want to revisit them.']
];
const benefits = [
  ['Lifetime Access', 'One card, yours forever', 'M20 20C15 13 13 10 9 10a10 10 0 0 0 0 20c8 0 14-20 22-20a10 10 0 0 1 0 20c-4 0-7-3-11-10Z'],
  ['Private & Secure', 'PIN-protected profiles', 'M20 2C16 6 10 7 5 8v10c0 10 6 16 15 20 9-4 15-10 15-20V8c-5-1-11-2-15-6ZM20 26l-6-6a4 4 0 0 1 6-6 4 4 0 0 1 6 6Z'],
  ['Photos & Videos', 'Your shared albums', 'M10 10h24q3 0 3 3v20q0 3-3 3H10q-3 0-3-3V13q0-3 3-3ZM2 27V8q0-4 4-4h24M7 30l8-8 6 6 9-10 7 7M18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z'],
  ['Instant QR Access', 'Just scan to relive', 'M4 14V4h10v10ZM26 14V4h10v10ZM4 36V26h10v10ZM4 20h16V4M26 20h10M20 26v10M26 26h4v5h6v5M26 36h2M36 25v1']
];
export const commonQuestions = [
  { id: 1, question: 'What happens when I scan my Couple Card?', answer: 'Your first scan opens the registration page. Once you activate your card, the same QR code takes you to your couple profile.' },
  { id: 2, question: 'Can we keep certain memories private?', answer: 'Yes. You can set the visibility of individual memories, photos and videos. Direct profile links always require your couple PIN.' },
  { id: 3, question: 'Does our membership expire?', answer: 'Your Couple Card includes lifetime membership. You can keep adding new memories to the same profile.' }
];

export function Arrow() {
  return <svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.65" fill="none" aria-hidden="true"><path d="M3 12h18m-7-7 7 7-7 7"/></svg>;
}

function CardGuide() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0);
  function open() {
    setStep(0);
    dialog.current?.showModal();
  }
  return (
    <>
      <button type="button" className="lh-play" onClick={open}>
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
          <circle cx="16" cy="16" r="15" stroke="currentColor" strokeWidth="1.3" fill="none"/>
          <path fill="currentColor" d="M13 10.8q0-1 1-.45l8 5.1q.8.55 0 1.1l-8 5.1q-1 .55-1-.45Z"/>
        </svg>
        How It Works
      </button>
      <div className="lh-keepsake">
        <button type="button" className="lh-card" aria-label="Explore the sample Couple Card" onClick={open}>
          <CoupleCard />
        </button>
        <div className="lh-note" aria-hidden="true">
          One scan,<br/>a lifetime.
          <svg viewBox="0 0 116 64" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M109 4C93 53 35 58 6 38m22-4L5 38l14 19"/>
          </svg>
        </div>
      </div>
      <dialog className="lh-guide" ref={dialog} aria-labelledby="guide-title" onClick={e => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}>
        <div>
          <button type="button" className="lh-close" aria-label="Close guide" onClick={() => dialog.current?.close()}>×</button>
          <div className="lh-stage" key={step}>
            {step === 0 ? <CoupleCard /> :
              <Image src={`/luma/memory-${step}.webp`} fill sizes="500px" alt="" />}
          </div>
          <div className="lh-slide" aria-live="polite">
            <span className="lh-kicker">How it works · 0{step + 1} / 03</span>
            <h2 id="guide-title">{steps[step][0]}</h2>
            <p>{steps[step][1]}</p>
            {!step && <small>Sample card only. This QR links to the guide.</small>}
          </div>
          <div className="lh-controls">
            {step > 0 && <button type="button" onClick={() => setStep(step - 1)}>Back</button>}
            {step < steps.length - 1 ?
              <button type="button" className="lh-primary" onClick={() => setStep(step + 1)}>Next <Arrow /></button> :
              <Link className="lh-primary" href="/order-now">Order Your Card <Arrow /></Link>}
          </div>
        </div>
      </dialog>
    </>
  );
}

export default function PublicHome() {
  const [site, setSite] = useState<Site>();
  useEffect(() => {
    const controller = new AbortController();
    api('/public/site', { signal: controller.signal }, 'none').then(setSite).catch(() => {});
    return () => controller.abort();
  }, []);
  const home = site?.settings?.homepage;
  const contact = site?.settings?.contact;
  const faqs = site?.faqs?.length ? site.faqs.slice(0, 5) : commonQuestions;
  return (
    <main className="lh-home">
      <section className="lh-hero">
        <div className="lh-sunset">
          <Image src="/luma/shore.webp" alt="" fill preload unoptimized />
        </div>
        <div className="lh-wrap">
          <div className="lh-intro">
            <p className="lh-kicker">
              <svg viewBox="0 0 48 24" width="48" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M0 12h24m12 8-7-7c-6-7 3-12 7-6 5-6 13-1 7 6Z"/>
              </svg>
              Premium QR Couple Cards
            </p>
            <h1>{home?.heading && home.heading !== heading ? home.heading :
              <>Your Love Story, <em>Preserved <span>Forever.
                <svg viewBox="0 0 240 19" preserveAspectRatio="none" aria-hidden="true">
                  <path d="M2 17Q85-9 236 10Q94 1 2 17M39 18Q119 3 202 13Q118 7 39 18"/>
                </svg>
              </span></em></>}
            </h1>
            <p className="lh-summary">{home?.subheading || 'Create your own digital space for pictures, videos, memories and special moments.'}</p>
          </div>
          <div className="lh-actions">
            <Link href="/order-now" className="lh-primary">Order Your Couple Card <Arrow /></Link>
            <CardGuide />
          </div>
        </div>
      </section>
      <section aria-label="Card features" className="lh-perks">
        <div className="lh-wrap">
          {benefits.map(([title, text, path]) => (
            <div key={title}>
              <svg viewBox="-3 0 46 40" stroke="currentColor" strokeWidth="1.9" fill="none" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={path}/></svg>
              <div><h2>{title}</h2><p>{text}</p></div>
            </div>
          ))}
        </div>
      </section>
      <section id="how-it-works" className="lh-story lh-wrap">
        <div className="lh-album">
          {['Holding hands at sunset', 'A walk on the beach', 'A couple laughing together'].map((alt, i) =>
            <Image key={alt} src={`/luma/memory-${i}.webp`} alt={alt} width={750} height={1024} sizes="(max-width: 860px) 43vw, 21vw" />)}
        </div>
        <div>
          <span className="lh-kicker">How it works</span>
          <h2>From a single scan to <em>your story.</em></h2>
          <ol>{steps.map(([title, text]) => <li key={title}><h3>{title}</h3><p>{text}</p></li>)}</ol>
          <Link className="lh-text" href="/features">Explore all features <Arrow /></Link>
        </div>
      </section>
      {!!site?.testimonials?.length && (
        <section className="lh-quotes lh-wrap">
          <h2>Stories from <em>our couples</em></h2>
          <div className="lh-grid">{site.testimonials.map(item => (
            <figure key={item.id}><blockquote>“{item.quote}”</blockquote>
              <figcaption>{item.customer_name}{item.rating ? ` · ${item.rating}/5` : ''}</figcaption>
            </figure>
          ))}</div>
        </section>
      )}
      <section id="pricing" className="lh-offer">
        <div className="lh-wrap">
          <span className="lh-kicker">Couple Cards &amp; Pricing</span>
          <h2>A keepsake for <em>the two of you.</em></h2>
          {site?.products?.length ?
            <div className="lh-grid">{site.products.slice(0, 3).map(product => (
              <article key={product.id}>
                <h3>{product.name}</h3><p>{product.description}</p>
                <strong>{product.currency} {product.price}</strong>
                <Link href="/order-now" className="lh-primary">Order Now <Arrow /></Link>
              </article>
            ))}</div> :
            <><p>A personalized card with your names, a unique QR code and lifetime access to your shared profile. Request current pricing when you order.</p>
              <Link href="/order-now" className="lh-primary">Order Your Couple Card <Arrow /></Link></>}
          <Link href={site?.products?.length ? '/pricing' : '/our-couple-cards'} className="lh-text">
            {site?.products?.length ? 'View all pricing' : 'Explore Couple Cards'} <Arrow />
          </Link>
        </div>
      </section>
      <section id="faq" className="lh-faq lh-wrap">
        <div>
          <h2>Frequently asked <em>questions</em></h2>
          <Link className="lh-text" href="/contact-us">Contact us <Arrow /></Link>
          {contact?.email && <p>{contact.email}</p>}
          {contact?.phone && <p>{contact.phone}</p>}
          {contact?.address && <p>{contact.address}</p>}
        </div>
        <div>
          {faqs.map(faq => <details key={faq.id}><summary>{faq.question}</summary><p>{faq.answer}</p></details>)}
          {!!site?.faqs?.length && <Link href="/faq" className="lh-text">All FAQs <Arrow /></Link>}
        </div>
      </section>
    </main>
  );
}
