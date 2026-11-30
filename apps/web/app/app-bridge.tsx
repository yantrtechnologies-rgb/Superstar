'use client';

import { useEffect } from 'react';

type Listener = { remove: () => void };
type Plugin = { addListener: (event: string, handler: (data: never) => void) => Promise<Listener> | Listener };
type CapacitorApp = Plugin;
type FirebaseMessaging = Plugin & {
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

const sameSite = (url: string | undefined) => {
  try {
    const target = new URL(url ?? '', window.location.href);
    return target.origin === window.location.origin ? target.href : null;
  } catch { return null; }
};

async function registerToken(token: string, platform: string) {
  // Re-register at most once a day per token (and again whenever the token changes).
  const key = `superstar-push:${token.slice(-24)}`;
  if (Number(localStorage.getItem(key) ?? 0) > Date.now() - 86_400_000) return;
  const response = await fetch('/api/push', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, platform }),
  }).catch(() => null);
  if (response?.ok) localStorage.setItem(key, String(Date.now()));
}

/**
 * Inside the Superstar Android/iOS app only:
 * - sign-in returns and email sign-in links on superstar.xolnet.in (App Links / Universal Links) load in the app;
 * - once someone is signed in, the app asks for notification permission and registers for push notifications;
 * - tapping a notification opens the page it is about.
 */
export function AppBridge() {
  useEffect(() => {
    const capacitor = (window as CapacitorWindow).Capacitor;
    if (!capacitor?.isNativePlatform?.()) return;
    const listeners: Listener[] = [];
    const keep = (value: Promise<Listener> | Listener) => { Promise.resolve(value).then((listener) => listeners.push(listener)).catch(() => undefined); };
    const app = capacitor.Plugins?.App;
    if (app) {
      keep(app.addListener('appUrlOpen', (({ url }: { url: string }) => {
        const target = sameSite(url);
        if (target) window.location.href = target;
      }) as (data: never) => void));
    }
    const messaging = capacitor.Plugins?.FirebaseMessaging;
    // Push needs a signed-in user, so only register inside the app area (not on the sign-in pages).
    if (messaging && window.location.pathname.startsWith('/app')) {
      const platform = capacitor.getPlatform?.() === 'ios' ? 'ios' : 'android';
      keep(messaging.addListener('notificationActionPerformed', (({ notification }: { notification?: { data?: { url?: string } } }) => {
        const target = sameSite(notification?.data?.url);
        if (target) window.location.href = target;
      }) as (data: never) => void));
      keep(messaging.addListener('tokenReceived', (({ token }: { token: string }) => { void registerToken(token, platform); }) as (data: never) => void));
      void (async () => {
        try {
          const permission = await messaging.requestPermissions();
          if (permission.receive !== 'granted') return;
          const { token } = await messaging.getToken();
          if (token) await registerToken(token, platform);
        } catch { /* push not set up in this build */ }
      })();
    }
    return () => listeners.forEach((listener) => listener.remove());
  }, []);
  return null;
}
