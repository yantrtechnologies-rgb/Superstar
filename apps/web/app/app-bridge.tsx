'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { appLockEnabled, haptic, verifyBiometric } from '../lib/native';
import { useT } from '../lib/i18n-client';

type Listener = { remove: () => void };
type Plugin = { addListener: (event: string, handler: (data: never) => void) => Promise<Listener> | Listener };
type CapacitorApp = Plugin & { getLaunchUrl?: () => Promise<{ url?: string } | undefined> };
type FirebaseMessaging = Plugin & {
  checkPermissions: () => Promise<{ receive: string }>;
  requestPermissions: () => Promise<{ receive: string }>;
  getToken: () => Promise<{ token: string }>;
};
type CapacitorWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      App?: CapacitorApp; FirebaseMessaging?: FirebaseMessaging; Badge?: { clear: () => Promise<void> };
      Browser?: { open: (options: { url: string }) => Promise<void>; close: () => Promise<void> };
      AppShortcuts?: {
        set: (options: { shortcuts: { id: string; title: string; description?: string }[] }) => Promise<void>;
        addListener: (event: 'click', handler: (data: { shortcutId: string }) => void) => Promise<Listener> | Listener;
      };
    };
  };
};

/** Paths the app may be sent to from outside (sign-in returns, email links, notifications). */
const allowedPaths = /^\/(app(\/|$)|api\/connect\/|api\/auth\/callback\/|login\/confirm$|connect\/|review\/)/;

function safeTarget(url: string | undefined) {
  if (!url) return null;
  try {
    const target = new URL(url);
    return target.origin === window.location.origin && allowedPaths.test(target.pathname) ? target.href : null;
  } catch { return null; }
}

const verifierKey = 'superstar-app-verifier';
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Google refuses to sign in inside an app's web view, so the whole sign-in runs in the phone's browser and comes back
 * as a one-time code on the app's own link scheme. The verifier never leaves the app; the browser sees only its hash.
 */
async function startBrowserSignIn(browser: { open: (options: { url: string }) => Promise<void> }) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  localStorage.setItem(verifierKey, verifier);
  await browser.open({ url: `${window.location.origin}/login/app?challenge=${challenge}` });
}

/** The app's own link (in.xolnet.superstar://auth?code=...) that ends a browser sign-in. */
function signInReturn(url: string | undefined) {
  if (!url?.startsWith('in.xolnet.superstar://auth')) return null;
  // A network connection that finished in the browser: load its return address here, where the session is.
  const connect = new URL(url).searchParams.get('connect');
  if (connect) return /^\/api\/connect\/[a-z-]+\?/.test(connect) ? connect : null;
  const code = new URL(url).searchParams.get('code');
  const verifier = localStorage.getItem(verifierKey);
  if (!code || !verifier) return null;
  localStorage.removeItem(verifierKey);
  return `/login/app/exchange?code=${encodeURIComponent(code)}&verifier=${encodeURIComponent(verifier)}`;
}

/** The iPhone app opens any address that does not begin with /app in Safari (see lib/iphone-app.ts). */
const isIphoneApp = () => {
  const capacitor = (window as CapacitorWindow).Capacitor;
  return Boolean(capacitor?.isNativePlatform?.()) && capacitor?.getPlatform?.() === 'ios';
};
const staysInApp = (path: string) => path.startsWith('/app');

/** Loads one of this site's addresses, keeping the iPhone app inside itself. */
async function go(href: string) {
  let target = new URL(href, window.location.origin);
  if (isIphoneApp() && !staysInApp(target.pathname)) {
    if (/^\/(api|login\/app\/exchange)(\/|$)/.test(target.pathname)) {
      // These do something (finish a sign-in or a connection) and then redirect: do that in the background, then
      // open the page they lead to.
      const answer = await fetch(target.href, { cache: 'no-store' }).catch(() => null);
      target = new URL(answer?.url || '/app', window.location.origin);
      if (target.origin !== window.location.origin || target.pathname.startsWith('/api/')) target = new URL('/app', window.location.origin);
    }
    if (!staysInApp(target.pathname)) target.pathname = '/app-ios' + target.pathname;
  }
  window.location.href = target.href;
}

async function registerToken(token: string, platform: string) {
  // Sent on every full load of the app area, so the phone always belongs to whoever is signed in now (the server
  // only writes when that changes). The token is kept in a cookie so signing out can unregister this phone.
  const response = await fetch('/api/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, platform }),
  }).catch(() => null);
  if (response?.ok) document.cookie = `superstar_push=${encodeURIComponent(token)}; Path=/; Max-Age=31536000; Secure; SameSite=Lax`;
}

/**
 * Inside the Superstar Android/iOS app only:
 * - sign-in returns and email sign-in links on superstar.xolnet.in (App Links / Universal Links) load in the app,
 *   including the link that started the app from closed;
 * - once someone is signed in, the app asks for notification permission and registers for push notifications;
 * - tapping a notification opens the page it is about.
 */
export function AppBridge() {
  const t = useT();
  const [locked, setLocked] = useState(false);
  useEffect(() => {
    const capacitor = (window as CapacitorWindow).Capacitor;
    if (!capacitor?.isNativePlatform?.()) return;
    let disposed = false;
    const listeners: Listener[] = [];
    const keep = (value: Promise<Listener> | Listener) => {
      Promise.resolve(value).then((listener) => { if (disposed) listener.remove(); else listeners.push(listener); }).catch(() => undefined);
    };
    let reloadTimer = 0;
    const open = (url: string | undefined) => {
      const exchange = signInReturn(url);
      if (exchange) {
        window.clearTimeout(reloadTimer);
        void capacitor.Plugins?.Browser?.close().catch(() => undefined);
        void go(exchange);
        return;
      }
      const target = safeTarget(url);
      if (target && target !== window.location.href) void go(target);
    };
    // A plain form that loads another page (Confirm sign-in) would leave the iPhone app.
    const onPlainForm = (event: Event) => {
      const form = event.target as HTMLFormElement | null;
      if (event.defaultPrevented || !isIphoneApp() || form?.method !== 'get') return;
      const target = new URL(form.action);
      if (target.origin !== window.location.origin || staysInApp(target.pathname)) return;
      event.preventDefault();
      target.search = new URLSearchParams([...new FormData(form)].map(([key, value]) => [key, String(value)])).toString();
      void go(target.href);
    };
    document.addEventListener('submit', onPlainForm);
    // "Sign in with Google" in the app: run it in the phone's browser instead of the form's normal action.
    const onGoogle = (event: Event) => {
      const browser = capacitor.Plugins?.Browser;
      const form = event.target as HTMLFormElement | null;
      if (!browser || !form?.classList?.contains('google-sign-in')) return;
      event.preventDefault();
      // Also skips the hand-off detector below: this return is handled by the app's own link, not a reload.
      event.stopImmediatePropagation();
      void startBrowserSignIn(browser).catch(() => undefined);
    };
    document.addEventListener('submit', onGoogle, true);
    const app = capacitor.Plugins?.App;
    if (app) {
      keep(app.addListener('appUrlOpen', (({ url }: { url: string }) => open(url)) as (data: never) => void));
      // A link that launched the app from closed arrives here, not as an appUrlOpen event. Handle it once.
      void app.getLaunchUrl?.().then((launch) => {
        const key = `superstar-launch:${launch?.url ?? ''}`;
        if (launch?.url && !sessionStorage.getItem(key)) { sessionStorage.setItem(key, '1'); open(launch.url); }
      }).catch(() => undefined);
    }
    // Home-screen quick actions (long-press the app icon) for the workspace used last.

    const shortcuts = capacitor.Plugins?.AppShortcuts;
    if (shortcuts) {
      void shortcuts.set({ shortcuts: [
        { id: 'new-post', title: t('New post'), description: t('Write and schedule a post') },
        { id: 'approvals', title: t('Approvals'), description: t('Posts waiting for review') },
        { id: 'calendar', title: t('Calendar'), description: t('Your publishing calendar') },
      ] }).catch(() => undefined);
      keep(shortcuts.addListener('click', ({ shortcutId }) => {
        const slug = localStorage.getItem('superstar-last-workspace');
        const page = { 'new-post': '/posts/new', approvals: '/posts', calendar: '/calendar' }[shortcutId];
        window.location.href = slug && page ? `/app/${slug}${page}` : '/app';
      }));
    }
    // The icon badge counts posts waiting for approval; opening the app clears it.
    void capacitor.Plugins?.Badge?.clear().catch(() => undefined);
    // A light tap when a form is sent (approve, schedule, publish, save).
    let lastSubmit = 0;
    let handedOff = false;
    const onSubmit = () => { lastSubmit = Date.now(); haptic(); };
    document.addEventListener('submit', onSubmit, true);
    // App lock: ask for Face ID / fingerprint on open, and after a minute in the background.
    let hiddenAt = 0;
    if (appLockEnabled()) setLocked(true);
    if (app) {
      keep(app.addListener('appStateChange', (({ isActive }: { isActive: boolean }) => {
        if (!isActive) {
          hiddenAt = Date.now();
          // Leaving the app right after sending a form means the form handed off to another app (Google sign-in,
          // Connect a network), which opens in the browser.
          handedOff = hiddenAt - lastSubmit < 8000;
          return;
        }
        if (appLockEnabled() && hiddenAt && Date.now() - hiddenAt > 60_000) setLocked(true);
        // That form never finishes inside this app, and the page runs one form action at a time, so it would
        // block every later button. Start the page afresh.
        // Wait a moment first: when the other app returns with a link of ours, that link navigates instead.
        if (handedOff || document.querySelector('[aria-busy="true"]')) {
          handedOff = false;
          reloadTimer = window.setTimeout(() => window.location.reload(), 1200);
        }
      }) as (data: never) => void));
    }
    return () => {
      disposed = true;
      document.removeEventListener('submit', onSubmit, true);
      document.removeEventListener('submit', onGoogle, true);
      document.removeEventListener('submit', onPlainForm);
      listeners.forEach((listener) => listener.remove());
    };
  }, []);
  // Push (and the quick-action workspace) start when the person reaches the app area, including after a sign-in
  // that moves there without a full page load.
  const pathname = usePathname();
  const inApp = /^\/app(\/|$)/.test(pathname ?? '');
  // Moving between pages does not load them afresh, but a later reload would: keep an address the iPhone app may load.
  useEffect(() => {
    if (pathname && isIphoneApp() && !staysInApp(pathname)) {
      // Auth.js shows its "Check your inbox" page at an address of its own, which only redirects to the real one.
      const page = pathname === '/api/auth/verify-request' ? '/login/check-email' : pathname + window.location.search + window.location.hash;
      window.history.replaceState(null, '', '/app-ios' + page);
    }
  }, [pathname]);
  useEffect(() => {
    const workspace = pathname?.match(/^\/app\/([a-z0-9-]{1,64})(\/|$)/)?.[1];
    if (workspace) localStorage.setItem('superstar-last-workspace', workspace);
  }, [pathname]);
  useEffect(() => {
    const capacitor = (window as CapacitorWindow).Capacitor;
    if (!capacitor?.isNativePlatform?.() || !inApp) return;
    let disposed = false;
    const listeners: Listener[] = [];
    const keep = (value: Promise<Listener> | Listener) => {
      Promise.resolve(value).then((listener) => { if (disposed) listener.remove(); else listeners.push(listener); }).catch(() => undefined);
    };
    const open = (url: string | undefined) => {
      const target = safeTarget(url);
      if (target && target !== window.location.href) void go(target);
    };
    const messaging = capacitor.Plugins?.FirebaseMessaging;
    // Push needs a signed-in user, so only register inside the app area (not on the sign-in pages).
    if (messaging) {
      const platform = capacitor.getPlatform?.() === 'ios' ? 'ios' : 'android';
      keep(messaging.addListener('notificationActionPerformed', (({ notification }: { notification?: { data?: { url?: string } } }) => {
        open(notification?.data?.url);
      }) as (data: never) => void));
      void (async () => {
        try {
          let permission = await messaging.checkPermissions();
          if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') permission = await messaging.requestPermissions();
          if (disposed || permission.receive !== 'granted') return;
          keep(messaging.addListener('tokenReceived', (({ token }: { token: string }) => { void registerToken(token, platform); }) as (data: never) => void));
          const { token } = await messaging.getToken();
          if (token && !disposed) await registerToken(token, platform);
        } catch { /* push not set up in this build */ }
      })();
    }
    return () => { disposed = true; listeners.forEach((listener) => listener.remove()); };
  }, [inApp]);
  useEffect(() => {
    if (!locked) return;
    void verifyBiometric(t('Unlock Superstar')).then((ok) => { if (ok) setLocked(false); });
  }, [locked]);
  if (!locked) return null;
  return (
    <div className="app-lock" role="dialog" aria-modal="true" aria-label={t('Superstar is locked')}>
      <p className="app-lock-title">{t('Superstar is locked')}</p>
      <button type="button" className="primary" onClick={() => void verifyBiometric(t('Unlock Superstar')).then((ok) => { if (ok) setLocked(false); })}>{t('Unlock')}</button>
    </div>
  );
}
