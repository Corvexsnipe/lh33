'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { api } from '../lib/api';
import CoupleCard, { HeartMark } from './CoupleCard';
import { Arrow, commonQuestions, steps } from './PublicHome';

const pages = {
  'our-couple-cards': ['The collection', 'Our Couple', 'Cards', 'A wallet-sized keepsake that opens your personal album. Scan the QR code to see your photos, films and the story behind them.'],
  'how-it-works': ['How it works', 'From your first', 'scan', 'One QR code stays with you from the day you activate your card to your next anniversary and beyond.'],
  features: ['Features', 'Inside your', 'album', 'Keep the date, the photograph and the words you want to remember together in one place.'],
  'about-us': ['About Luma Hearts', 'A place for', 'two', 'We created LUMA HEARTS for the moments that get lost in a camera roll. A Couple Card brings them back with a single scan.'],
  pricing: ['Pricing', 'One card,', 'a lifetime', 'Your Couple Card includes lifetime access to your digital profile. No monthly subscription.'],
  faq: ['Help centre', 'Frequently asked', 'questions', 'Find answers about your card, your profile and who can see your memories.'],
  'order-now': ['Order now', 'Your Couple', 'Card', 'Send an order request with your contact details and the number of cards you’d like.'],
  'contact-us': ['Contact us', 'Get in', 'touch', 'Have a question about your card or need help with your account? Leave us a note.']
};
const features = [
  ['Shared albums', 'Organise your favourite photos and videos by trip, occasion or year.'],
  ['A timeline for two', 'Write a note beside a memory and count down to your next anniversary.'],
  ['Privacy by choice', 'Choose who can see each memory. Direct profile links always require your couple PIN.']
];
const details = [
  ['Made for your wallet', 'A credit-card sized keepsake with a unique card ID and QR code.'],
  ['Personal to you', 'Add your names, a cover photo and the story of how you met.'],
  ['Yours to keep', 'Lifetime membership means you can keep adding to the same profile.']
];
type Slug = keyof typeof pages;

export default function InfoPage({ slug }: { slug: Slug }) {
  const [site, setSite] = useState<any>(null);
  useEffect(() => {
    const controller = new AbortController();
    api('/public/site', {signal: controller.signal}, 'none').then(setSite).catch(() => null);
    return () => controller.abort();
  }, []);
  const [label, title, accent, text] = pages[slug];
  const cms = site?.pages?.find((page: any) => page.slug === slug);
  const contact = site?.settings?.contact;
  const order = slug === 'order-now';
  const form = order || slug === 'contact-us';
  const faq = slug === 'faq';
  const pricing = slug === 'pricing';
  const product = pricing || order || slug === 'our-couple-cards';
  const items = slug === 'how-it-works' ? steps : product ? details : features;
  const questions: typeof commonQuestions = site?.faqs?.length ? site.faqs : commonQuestions;
  return <main className="inner">
    <section className={`spread lh-wrap ${form ? 'inquiry' : ''} ${faq ? 'lh-faq' : ''}`}>
      <div>
        <span className="lh-kicker"><HeartMark/>{label}</span>
        <h1>{cms?.title || <>{title} <em>{accent}.</em></>}</h1>
        <p className="lede">{cms?.content || text}</p>
        {!form && <Link href={faq || (pricing && !site?.products?.length) ? '/contact-us' : '/order-now'} className="lh-primary">
          {faq ? 'Contact us' : pricing && !site?.products?.length ? 'Ask about pricing' : 'Order Your Couple Card'} <Arrow/>
        </Link>}
        {order && <CardArt/>}
        {slug === 'contact-us' && <>
          <address>
            {contact?.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
            {contact?.phone && <a href={`tel:${contact.phone}`}>{contact.phone}</a>}
            {contact?.address && <p>{contact.address}</p>}
          </address>
          <Link className="lh-text" href="/faq">Read the FAQs <Arrow/></Link>
        </>}
      </div>
      {form ? <RequestForm order={order}/> : faq ?
        <div>{questions.map(q => <details key={q.id}><summary>{q.question}</summary><p>{q.answer}</p></details>)}</div>
        : product ? <CardArt/> :
        <div className={`prints prints-${slug}`} aria-hidden="true">
          <div/><div/><span>Every love story deserves a place.</span>
        </div>}
    </section>
    {pricing && !!site?.products?.length && <section className="rate-list lh-wrap">
      {site.products.map((p: any) => <article key={p.id}>
        <div><h2>{p.name}</h2><p>{p.description}</p></div>
        <strong>{p.currency} {p.price}</strong><Link href="/order-now" className="lh-text">Order now <Arrow/></Link>
      </article>)}
    </section>}
    {!form && !faq && <section className="chapters"><ol className="lh-wrap">
      {items.map(([name, body], i) => <li key={name}>
        <span>0{i+1}</span><h2>{name}</h2><p>{body}</p>
      </li>)}
    </ol></section>}
  </main>;
}

function CardArt() {
  return <div className="card-art"><CoupleCard/></div>;
}

function RequestForm({order}: {order: boolean}) {
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    setSending(true);
    setMessage('');
    try {
      await api(order ? '/public/orders' : '/public/support', {
        method: 'POST', body: JSON.stringify(order ? {...fields, quantity: Number(fields.quantity)} : fields)
      }, 'none');
      form.reset();
      setMessage(order ? 'Thank you. Your order request was received.' : 'Thank you. Your message was received.');
    } catch (error: any) { setMessage(error.message); }
    finally { setSending(false); }
  }
  return <form className="card request fields" onSubmit={submit}>
    <h2>{order ? 'Order details' : 'Send a message'}</h2>
    <label>Full name<input name={order ? 'customer_name' : 'name'} autoComplete="name" required minLength={2} maxLength={order ? 180 : 160}/></label>
    <label>Email address<input name="email" type="email" autoComplete="email" required/></label>
    {order ? <>
      <div className="order-pair">
        <label>Phone <small>Optional</small><input name="phone" type="tel" autoComplete="tel" maxLength={60}/></label>
        <label>Quantity<input name="quantity" type="number" min="1" max="500" defaultValue="1" required/></label>
      </div>
      <label>Notes <small>Optional</small><textarea rows={3} maxLength={2000} name="notes" placeholder="Anything we should know?"/></label>
    </> : <>
      <label>Subject<input name="subject" required minLength={2} maxLength={200}/></label>
      <label>Message<textarea name="message" rows={5} required minLength={5} maxLength={5000}/></label>
    </>}
    <button disabled={sending}>{sending ? 'Sending…' : order ? 'Submit order request' : 'Send message'} <Arrow/></button>
    {message && <p role="status" className="notice">{message}</p>}
  </form>;
}
