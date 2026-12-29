import { headers } from 'next/headers';

/**
 * The iPhone app starts at /app and keeps only addresses that begin with /app inside itself: a full page load of any
 * other address opens in Safari, and the app then shows its "You're offline" page (Capacitor's iOS navigation rule;
 * app version 1.0.52 and older). Every page can therefore also be opened under /app-ios (next.config.mjs), and the
 * iPhone app uses those addresses for pages outside /app, such as sign-in.
 */
export const iphonePrefix = '/app-ios';

/**
 * The iPhone/iPad app's web view: Apple's browser engine without "Safari/", which every real browser there adds.
 * Other apps' built-in browsers can match too; they get the same page at the other address, so nothing is lost.
 */
export function isAppleWebView(agent: string) {
  return /(iPhone|iPad|iPod|Macintosh).*AppleWebKit\//.test(agent) && !/Safari\//.test(agent);
}

/** The address to redirect this visitor to, for a page outside /app. */
export async function pageAddress(path: string) {
  return isAppleWebView((await headers()).get('user-agent') ?? '') ? iphonePrefix + path : path;
}
