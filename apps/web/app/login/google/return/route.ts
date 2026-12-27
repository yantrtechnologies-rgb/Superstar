import { NextRequest } from 'next/server';
import { handlers } from '../../../../auth';
import { googleSignInConfig, signInConfigured } from '../../../../lib/auth-config';

export const dynamic = 'force-dynamic';

const escape = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Where Google sends people back after they pick their account. It is deliberately not under /api/auth/: the installed
 * Superstar app opens those addresses itself (App Links), where the cookies this browser got at the start of the
 * sign-in are missing, so the sign-in always failed. Auth.js finishes the sign-in here, inside the browser.
 *
 * It answers with a page that moves on, not a redirect: a redirect chain that started at Google could still open the
 * app at /app, where the person is not signed in.
 */
export async function GET(request: NextRequest) {
  if (!signInConfigured() || !googleSignInConfig()) return Response.json({ error: 'Sign-in is unavailable' }, { status: 503 });
  const callback = new URL('/api/auth/callback/google', request.url);
  callback.search = new URL(request.url).search;
  const result = await handlers.GET(new NextRequest(callback, { headers: request.headers }));
  const location = result.headers.get('location');
  if (!location) return result;
  const headers = new Headers(result.headers);
  headers.delete('location');
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('Referrer-Policy', 'no-referrer');
  const next = escape(location);
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="0;url=${next}"><meta name="robots" content="noindex"><title>Signing in to Superstar</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;text-align:center;background:#0a0910;color:#f6ead8;font-family:system-ui,sans-serif}a{color:#9eecc8}</style></head>
<body><p>Signing you in… <a href="${next}">Continue</a></p></body></html>`, { status: 200, headers });
}
