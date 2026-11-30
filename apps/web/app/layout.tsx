import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppBridge } from './app-bridge';
import { siteUrl } from './company';
import './globals.css';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

const description = 'Plan, approve and publish social posts to Facebook, Instagram, LinkedIn, YouTube, X, Telegram and Discord from one calendar. '
  + 'Built for creators, marketing teams and agencies.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: 'Superstar – Social media scheduler for teams and agencies', template: '%s · Superstar' },
  description,
  applicationName: 'Superstar',
  // app/icon.png and app/apple-icon.png are picked up automatically as the site icon.
  openGraph: {
    type: 'website', siteName: 'Superstar', locale: 'en_IN',
    title: 'Superstar – Plan, approve and publish every social post from one calendar', description,
    images: [{ url: '/brand/superstar-app-icon-1024.png', width: 1024, height: 1024, alt: 'Superstar' }],
  },
  twitter: { card: 'summary', title: 'Superstar – Social media scheduler for teams and agencies', description, images: ['/brand/superstar-app-icon-1024.png'] },
};

export const viewport: Viewport = { themeColor: '#0a0910', colorScheme: 'dark' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" className={sans.variable}><body>{children}<AppBridge /></body></html>;
}
