import { appLoginChallenge, createAppLoginCode, prisma } from '@cadencedesk/data';
import { cookies } from 'next/headers';
import { auth } from '../../../../auth';
import { sessionCookie } from '../../../../lib/auth-config';

/**
 * The browser lands here after signing in for the mobile app. It gets a one-time code for the app, is signed out
 * again (the session belongs in the app, not the browser), and is sent to the app through its link scheme.
 */
export async function GET(request: Request) {
  const challenge = new URL(request.url).searchParams.get('challenge') ?? '';
  const session = await auth();
  if (!session?.user?.id || !appLoginChallenge.test(challenge)) {
    return new Response(null, { status: 303, headers: { Location: '/login/error', 'Cache-Control': 'no-store' } });
  }
  const code = await createAppLoginCode(session.user.id, challenge);
  const cookie = sessionCookie();
  const jar = await cookies();
  const token = jar.get(cookie.name)?.value;
  if (token) await prisma.session.deleteMany({ where: { sessionToken: token } });
  // A __Secure- cookie can only be cleared with the Secure flag, so set it expired rather than calling delete().
  jar.set(cookie.name, '', { httpOnly: true, sameSite: 'lax', path: '/', secure: cookie.secure, maxAge: 0 });
  const link = `in.xolnet.superstar://auth?code=${code}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Return to Superstar</title><meta name="robots" content="noindex">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;text-align:center;padding:24px;box-sizing:border-box;background:#123d2e;color:#f6ead8;font-family:system-ui,sans-serif}
a{display:inline-block;border-radius:999px;padding:12px 22px;font-size:16px;background:#9eecc8;color:#123d2e;font-weight:600;text-decoration:none}p{opacity:.85}</style></head>
<body><main><h1>You're signed in</h1><p>Returning to the Superstar app…</p><a id="open" href="${link}">Open Superstar</a></main>
<script>location.href=document.getElementById('open').href;</script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}