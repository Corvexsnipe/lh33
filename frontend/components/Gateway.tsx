import type { FormEvent, ReactNode } from 'react';
import { HeartMark } from './CoupleCard';

type Props = {
  children: ReactNode;
  label: string;
  title: ReactNode;
  hint?: string;
  art?: 'couple' | 'hands' | 'coast' | 'admin' | 'activate';
};

export default function Gateway({label, title, hint, children, art = 'couple'}: Props) {
  return <main className={`gateway gateway-${art}`}>
    <section className="gate-sheet">
      <div className="gate-photo" aria-hidden="true">
        <span>{art === 'admin' ? 'Luma Hearts' : 'Every Love Story'}<br/>
          <i>{art === 'admin' ? 'Administration' : 'Deserves a Place.'}</i>
        </span>
      </div>
      <div className="gate-copy">
        <p className="lh-kicker"><HeartMark/>{label}</p>
        <h1>{title}</h1>
        {hint && <p className="lede">{hint}</p>}
        {children}
      </div>
    </section>
  </main>;
}

export function ProfileAccess({pin, onPin, onUnlock, error, required = true}: {
  pin: string; onPin: (pin: string) => void; onUnlock: (e: FormEvent) => void; error: string; required?: boolean;
}) {
  return <Gateway art="hands" label="Couple profile" title={<>Your shared <em>memories.</em></>}
    hint={required ? 'Enter your couple PIN to unlock this private profile.' : 'Open the memories shared with this Couple Card.'}>
    <form onSubmit={onUnlock} className="fields">
      {required && <label>Couple PIN<input type="password" className="pin" inputMode="numeric" minLength={4} maxLength={12} required value={pin} onChange={e => onPin(e.target.value)}/></label>}
      <button>{required ? 'Unlock Profile' : 'Open Profile'}</button>
      {error && <p role="alert" className="notice">{error}</p>}
    </form>
  </Gateway>;
}
