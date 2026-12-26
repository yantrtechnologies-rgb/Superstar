import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppBridge } from './app-bridge';
import { siteUrl } from './company';
import { currencyMark } from '../lib/currency';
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
    images: [{ url: '/brand/superstar-icon-genz-1024.png', width: 1024, height: 1024, alt: 'Superstar' }],
  },
  twitter: { card: 'summary', title: 'Superstar – Social media scheduler for teams and agencies', description, images: ['/brand/superstar-icon-genz-1024.png'] },
};

export const viewport: Viewport = { themeColor: '#0a0910', colorScheme: 'dark' };

/**
 * Marks the page when it runs inside the Android/iOS app, before anything is drawn, so purchase buttons never flash
 * there (see .web-purchase in globals.css). The value is the platform: "ios" or "android". Capacitor adds window.Capacitor before the page's own scripts run.
 */
const nativeAppMark = "try{if(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform())document.documentElement.setAttribute('data-native-app',window.Capacitor.getPlatform?window.Capacitor.getPlatform():'')}catch(e){}";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // The scripts above may add attributes to <html> before React starts.
    <html lang="en" className={sans.variable} suppressHydrationWarning>
      <body><script dangerouslySetInnerHTML={{ __html: nativeAppMark + currencyMark }} />{children}<AppBridge /></body>
    </html>
  );
}
