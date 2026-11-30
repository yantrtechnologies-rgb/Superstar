'use client';

/**
 * The native features of the Superstar Android/iOS app, called from the website through Capacitor's bridge.
 * Every function is a no-op (or returns null/false) in a normal browser, so pages can use them unconditionally.
 */
type Listener = { remove: () => void };
type Plugins = {
  App?: {
    addListener: (event: string, handler: (data: never) => void) => Promise<Listener> | Listener;
    getLaunchUrl?: () => Promise<{ url?: string } | undefined>;
  };
  Camera?: { getPhoto: (options: Record<string, unknown>) => Promise<{ base64String?: string; format?: string }> };
  Share?: { share: (options: { title?: string; text?: string; url?: string; dialogTitle?: string }) => Promise<unknown> };
  Haptics?: { impact: (options: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void>; notification: (options: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void> };
  NativeBiometric?: {
    isAvailable: () => Promise<{ isAvailable: boolean; biometryType?: number }>;
    verifyIdentity: (options: Record<string, unknown>) => Promise<void>;
  };
  Badge?: { clear: () => Promise<void> };
  AppShortcuts?: {
    set: (options: { shortcuts: { id: string; title: string; description?: string; iosIcon?: number; androidIcon?: string }[] }) => Promise<void>;
    addListener: (event: 'click', handler: (data: { shortcutId: string }) => void) => Promise<Listener> | Listener;
  };
};
type CapacitorWindow = Window & { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string; Plugins?: Plugins } };

export function nativePlugins(): Plugins | null {
  if (typeof window === 'undefined') return null;
  const capacitor = (window as CapacitorWindow).Capacitor;
  return capacitor?.isNativePlatform?.() ? capacitor.Plugins ?? {} : null;
}

export function isNativeApp() { return nativePlugins() !== null; }

/** Takes a photo or picks one from the library with the phone's own camera/picker. Null when cancelled. */
export async function nativePhoto(source: 'CAMERA' | 'PHOTOS'): Promise<File | null> {
  const camera = nativePlugins()?.Camera;
  if (!camera) return null;
  try {
    // JPEG at most 2048 px wide keeps photos under Superstar's 2 MiB image limit.
    const photo = await camera.getPhoto({ source, resultType: 'base64', quality: 82, width: 2048, correctOrientation: true, allowEditing: false });
    if (!photo.base64String) return null;
    const bytes = Uint8Array.from(atob(photo.base64String), (c) => c.charCodeAt(0));
    const type = photo.format === 'png' ? 'image/png' : 'image/jpeg';
    return new File([bytes], `photo.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
  } catch {
    return null; // cancelled or permission refused
  }
}

/** Opens the phone's share sheet. Returns false when not in the app (callers then fall back to copying). */
export async function nativeShare(options: { title?: string; text?: string; url?: string }) {
  const share = nativePlugins()?.Share;
  if (!share) return false;
  try { await share.share({ ...options, dialogTitle: 'Share' }); } catch { /* dismissed */ }
  return true;
}

export function haptic(kind: 'tap' | 'success' = 'tap') {
  const haptics = nativePlugins()?.Haptics;
  if (!haptics) return;
  void (kind === 'success' ? haptics.notification({ type: 'SUCCESS' }) : haptics.impact({ style: 'LIGHT' })).catch(() => undefined);
}

/** App lock (Face ID / fingerprint): whether this phone can do it. */
export async function biometricAvailable() {
  const biometric = nativePlugins()?.NativeBiometric;
  if (!biometric) return false;
  try { return (await biometric.isAvailable()).isAvailable; } catch { return false; }
}

export async function verifyBiometric(reason: string) {
  const biometric = nativePlugins()?.NativeBiometric;
  if (!biometric) return true;
  try {
    await biometric.verifyIdentity({ reason, title: 'Unlock Superstar', subtitle: reason, description: '', useFallback: true, maxAttempts: 3 });
    return true;
  } catch {
    return false;
  }
}

const lockKey = 'superstar-app-lock';
export const appLockEnabled = () => typeof localStorage !== 'undefined' && localStorage.getItem(lockKey) === 'on';
export const setAppLock = (on: boolean) => { if (on) localStorage.setItem(lockKey, 'on'); else localStorage.removeItem(lockKey); };
