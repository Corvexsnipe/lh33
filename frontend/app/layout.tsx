import type { Metadata } from 'next';
import { SiteHeader, SiteFooter } from '../components/SiteNavigation';
import './globals.css';
import './luma.css';
import './interiors.css';
import './workspace.css';

export const metadata: Metadata = {
  title: 'LUMA HEARTS — Every Love Story Deserves a Place',
  description: 'A premium QR couple card platform for preserving pictures, videos, memories, and love stories.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
