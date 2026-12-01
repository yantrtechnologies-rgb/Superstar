import { createPasswordSession, redeemAppLoginCode } from '@cadencedesk/data';
import { cookies } from 'next/headers';
import { sessionCookie } from '../../../../lib/auth-config';

/** The mobile app trades the one-time code (plus the verifier only it knows) for its own session. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const userId = await redeemAppLoginCode(params.get('code') ?? '', params.get('verifier') ?? '');
  const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  if (!userId) return new Response(null, { status: 303, headers: { ...headers, Location: '/login/error' } });
  const { sessionToken, expires } = await createPasswordSession(userId);
  const cookie = sessionCookie();
  (await cookies()).set(cookie.name, sessionToken, { httpOnly: true, sameSite: 'lax', path: '/', secure: cookie.secure, expires });
  return new Response(null, { status: 303, headers: { ...headers, Location: '/app' } });
}