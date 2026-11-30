'use client';

import { useEffect } from 'react';

type Listener = { remove: () => void };
type CapacitorApp = { addListener: (event: 'appUrlOpen', handler: (data: { url: string }) => void) => Promise<Listener> | Listener };
type CapacitorWindow = Window & { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { App?: CapacitorApp } } };

/**
 * Inside the Superstar Android/iOS app only: when a sign-in return or email sign-in link on superstar.xolnet.in opens
 * the app (App Links / Universal Links), load it in the app instead of the phone's browser, so the session continues.
 */
export function AppBridge() {
  useEffect(() => {
    const capacitor = (window as CapacitorWindow).Capacitor;
    const app = capacitor?.isNativePlatform?.() ? capacitor.Plugins?.App : undefined;
    if (!app) return;
    let listener: Listener | undefined;
    Promise.resolve(app.addListener('appUrlOpen', ({ url }) => {
      try {
        const target = new URL(url);
        if (target.origin === window.location.origin) window.location.href = target.href;
      } catch { /* not a URL we handle */ }
    })).then((value) => { listener = value; });
    return () => listener?.remove();
  }, []);
  return null;
}
