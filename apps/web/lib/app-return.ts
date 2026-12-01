import { connectLinkActor } from '@cadencedesk/data';
import { cookies } from 'next/headers';
import { auth } from '../auth';
import { sessionCookie } from './auth-config';

/**
 * Connecting a network from the Superstar mobile app: the network's own sign-in opens in the phone's browser, and the
 * network then returns to this site in that browser, where nobody is signed in to Superstar. In that case the browser
 * is sent on to the app (through its own link scheme), and the app, which is signed in, finishes the connection by
 * loading the same return address. Another app that intercepts the link gains nothing: finishing needs the Superstar
 * session, which only the app has.
 * Returns null when this request should be handled normally.
 */
export async function appBounce(request: Request): Promise<Response | null> {
  const agent = request.headers.get('user-agent') ?? '';
  // A phone's real browser only: not a desktop, and not the app's own web view (that would loop).
  if (!/Android|iPhone|iPad|iPod/i.test(agent) || !/Safari\//.test(agent) || /; wv\)/.test(agent)) return null;
  // Signed in here already (a real session, not just a leftover cookie): finish in this browser.
  if ((await cookies()).get(sessionCookie().name) && (await auth().catch(() => null))?.user?.id) return null;
  const url = new URL(request.url);
  // A client using an agency's connect link has no Superstar session by design.
  const state = url.searchParams.get('state');
  if (state && (await connectLinkActor(state).catch(() => null))) return null;
  const link = `in.xolnet.superstar://auth?connect=${encodeURIComponent(url.pathname + url.search)}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Return to Superstar</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;text-align:center;padding:24px;box-sizing:border-box;background:#123d2e;color:#f6ead8;font-family:system-ui,sans-serif}
a.open{display:inline-block;border-radius:999px;padding:12px 22px;font-size:16px;background:#9eecc8;color:#123d2e;font-weight:600;text-decoration:none}p{opacity:.85}a.alt{color:#f6ead8}</style></head>
<body><main><h1>Almost done</h1><p>Returning to the Superstar app to finish connecting…</p><p><a class="open" id="open" href="${link.replace(/"/g, '&quot;')}">Open Superstar</a></p>
<p><a class="alt" href="/login">I'm not using the app: sign in here</a></p></main>
<script>location.href=document.getElementById('open').href;</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}