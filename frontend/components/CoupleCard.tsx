import { useId } from 'react';

export function HeartMark() {
  return (
    <svg viewBox="0 0 54 42" width="48" height="38" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M27 38C20 31 3 23 3 12 3 2 14-1 21 6l6 7 6-7c7-7 18-4 18 6 0 11-17 19-24 26Z"/>
      <path d="M27 13c-2-4-9-4-10 2-1 6 6 11 10 15 6-6 11-10 10-15-1-6-8-6-10-2Z"/>
    </svg>
  );
}

export default function CoupleCard() {
  const id = useId();
  return (
    <svg viewBox="0 0 540 340" role="img" aria-label="Sample Luma Hearts Couple Card for Ayaan and Zara with a QR code linking to the guide">
      <defs>
        <linearGradient id={`${id}-wine`} x2="1" y2=".85">
          <stop stopColor="#521026"/><stop offset=".33" stopColor="#912940"/>
          <stop offset=".65" stopColor="#67132e"/><stop offset="1" stopColor="#360b1e"/>
        </linearGradient>
        <linearGradient id={`${id}-foil`} x2="1" y2=".4">
          <stop stopColor="#e2aa7a"/><stop offset=".35" stopColor="#ffe8c4"/>
          <stop offset=".62" stopColor="#dc926c"/><stop offset="1" stopColor="#ffdbad"/>
        </linearGradient>
        <clipPath id={`${id}-cut`}><rect width="540" height="340" rx="25"/></clipPath>
      </defs>
      <g clipPath={`url(#${id}-cut)`}>
        <rect width="540" height="340" fill={`url(#${id}-wine)`}/>
        <g fill="none" stroke={`url(#${id}-foil)`}>
          <rect x="1" y="1" width="538" height="338" rx="24" strokeWidth="3"/>
          {Array.from({length: 17}, (_, n) => (
            <path key={n} opacity={n % 8 ? .34 : .84} strokeWidth={n % 8 ? .65 : 1.5}
              d={`M${208+n*12} -30 Q410 ${116-n*6} 580 ${109+n*4}
                  M-10 ${209+n*7} C85 ${390-n*4} 180 ${219+n*11} 288 374`}/>
          ))}
        </g>
        <g fill="#ffdfb2">
          <path d="M480 24q0 19-16 19 16 0 16 19 0-19 16-19-16 0-16-19M451 51q0 10-9 10 9 0 9 10 0-10 9-10-9 0-9-10"/>
          <g transform="translate(34 32)" color="#ffdfb2"><HeartMark/></g>
          <text x="94" y="59" fontFamily="Luma Serif,serif" fontWeight="600" fontSize="26" letterSpacing="2">LUMA HEARTS</text>
          <text x="36" y="179" fill="#fff3db" fontSize="55" fontFamily="Luma Script,cursive">Ayaan &amp; Zara</text>
          <text x="41" y="221" fontSize="15" letterSpacing="4.2">TOGETHER FOREVER</text>
          <text x="500" y="305" textAnchor="end" fontSize="14" fontWeight="600" letterSpacing="2.6">LIFETIME MEMBERSHIP</text>
        </g>
        <rect x="369" y="110" width="134" height="134" rx="10" fill="#fff8e9"/>
        <image href="/luma/guide.svg" x="371" y="112" width="130" height="130"/>
      </g>
    </svg>
  );
}
