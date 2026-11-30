'use client';

import { useEffect } from 'react';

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
    Plugins?: { App?: CapacitorApp; FirebaseMessaging?: FirebaseMessaging };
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
  useEffect(() => {
    const capacitor = (window as CapacitorWindow).Capacitor;
    if (!capacitor?.isNativePlatform?.()) return;
    let disposed = false;
    const listeners: Listener[] = [];
    const keep = (value: Promise<Listener> | Listener) => {
      Promise.resolve(value).then((listener) => { if (disposed) listener.remove(); else listeners.push(listener); }).catch(() => undefined);
    };
    const open = (url: string | undefined) => {
      const target = safeTarget(url);
      if (target && target !== window.location.href) window.location.href = target;
    };
    const app = capacitor.Plugins?.App;
    if (app) {
      keep(app.addListener('appUrlOpen', (({ url }: { url: string }) => open(url)) as (data: never) => void));
      // A link that launched the app from closed arrives here, not as an appUrlOpen event. Handle it once.
      void app.getLaunchUrl?.().then((launch) => {
        const key = `superstar-launch:${launch?.url ?? ''}`;
        if (launch?.url && !sessionStorage.getItem(key)) { sessionStorage.setItem(key, '1'); open(launch.url); }
      }).catch(() => undefined);
    }
    const messaging = capacitor.Plugins?.FirebaseMessaging;
    // Push needs a signed-in user, so only register inside the app area (not on the sign-in pages).
    if (messaging && window.location.pathname.startsWith('/app')) {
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
  }, []);
  return null;
}
