'use server';

import {
  allowPasswordAttempt, allowSignInEmail, appLoginChallenge, authenticatePassword, createPasswordSession, loginEmail, PasswordLoginError, passwordSchema, prisma, registerWithPassword,
} from '@cadencedesk/data';
import { AuthError } from 'next-auth';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { signIn } from '../../auth';
import { passwordSignInConfigured, sessionCookie, signInConfigured } from '../../lib/auth-config';

/**
 * The visitor's IP, from X-Real-IP, which Caddy sets to the connecting address (overwriting anything the visitor
 * sends). X-Forwarded-For is not used: Next.js adds its own entry, which would put every visitor in one bucket.
 * Without Caddy in front (local development, tests) there is no IP, and only the per-address limits apply.
 */
async function clientIp() {
  const ip = (await headers()).get('x-real-ip')?.trim();
  return ip && ip.length <= 64 && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : null;
}

export async function loginAction(form: FormData) {
  const email = loginEmail.safeParse(form.get('email'));
  if (!email.success || !signInConfigured()) redirect('/login/error');
  // Stop anyone using this form to flood an inbox or use up the email quota. The page looks the same either way.
  if (!(await allowSignInEmail(email.data, await clientIp()))) redirect('/login/check-email');
  await endCurrentSession();
  try {
    await signIn('resend', { email: email.data, redirectTo: form.get('intent') === 'channels' ? '/app?intent=channels' : '/app' });
  } catch (error) {
    if (error instanceof AuthError) redirect('/login/error');
    throw error;
  }
}

async function startSession(userId: string) {
  const { sessionToken, expires } = await createPasswordSession(userId);
  const cookie = sessionCookie();
  (await cookies()).set(cookie.name, sessionToken, {
    httpOnly: true, sameSite: 'lax', path: '/', secure: cookie.secure, expires,
  });
}

function destination(form: FormData) {
  // Sign-in started by the mobile app in the phone's browser ends on the page that hands the session to the app.
  const challenge = String(form.get('challenge') ?? '');
  if (form.get('intent') === 'app' && appLoginChallenge.test(challenge)) return '/login/app/done?challenge=' + challenge;
  return form.get('intent') === 'channels' ? '/app?intent=channels' : '/app';
}

export async function passwordLoginAction(form: FormData) {
  if (!passwordSignInConfigured()) redirect('/login?error=unavailable');
  // Limit guessing per IP and per address+IP, so strangers cannot lock someone else out or try many passwords.
  if (!(await allowPasswordAttempt(String(form.get('email') ?? ''), await clientIp()))) redirect('/login?error=locked');
  await endCurrentSession();
  let user: Awaited<ReturnType<typeof authenticatePassword>>;
  try {
    user = await authenticatePassword(String(form.get('email') ?? ''), String(form.get('password') ?? ''));
  } catch (error) {
    if (error instanceof PasswordLoginError) {
      redirect('/login?error=' + (error.message.startsWith('Too many') ? 'locked' : 'invalid'));
    }
    throw error;
  }
  // Accounts must confirm their email first; send a fresh confirmation link instead of signing in.
  if (!user.emailVerified && signInConfigured()) await sendConfirmation(user.email, form);
  await startSession(user.id);
  redirect(destination(form));
}

/** Emails a one-time link that confirms the address (Auth.js sets emailVerified) and signs the user in. */
async function sendConfirmation(email: string, form: FormData) {
  // Same email limits as sign-in links; skipping a confirmation email changes nothing the visitor can see.
  if (!(await allowSignInEmail(email, await clientIp()))) return;
  try {
    await signIn('resend', { email, redirectTo: destination(form) });
  } catch (error) {
    if (error instanceof AuthError) redirect('/login/error');
    throw error;
  }
}

/**
 * Signs out whoever is signed in on this browser before a new sign-in starts. Without this, Auth.js treats
 * a Google sign-in as "add this Google account to the current user" and the person lands in someone else's account.
 */
async function endCurrentSession() {
  const cookie = sessionCookie();
  const jar = await cookies();
  const token = jar.get(cookie.name)?.value;
  if (!token) return;
  await prisma.session.deleteMany({ where: { sessionToken: token } });
  // A __Secure- cookie can only be cleared with the Secure flag.
  jar.set(cookie.name, '', { httpOnly: true, sameSite: 'lax', path: '/', secure: cookie.secure, maxAge: 0 });
}

export async function googleSignInAction(form: FormData) {
  await endCurrentSession();
  try {
    await signIn('google', { redirectTo: destination(form) });
  } catch (error) {
    if (error instanceof AuthError) redirect('/login/error');
    throw error;
  }
}

export async function signupAction(form: FormData) {
  if (!passwordSignInConfigured()) redirect('/signup?error=unavailable');
  const email = loginEmail.safeParse(form.get('email'));
  const password = passwordSchema.safeParse(form.get('password'));
  if (!email.success) redirect('/signup?error=email');
  if (!password.success) redirect('/signup?error=password');
  if (form.get('password') !== form.get('confirm')) redirect('/signup?error=mismatch');
  await endCurrentSession();
  let userId: string;
  try {
    const user = await registerWithPassword(email.data, password.data, String(form.get('name') ?? ''));
    userId = user.id;
  } catch (error) {
    if (error instanceof PasswordLoginError) redirect('/signup?error=exists');
    throw error;
  }
  // New accounts confirm their email before they can sign in.
  if (signInConfigured()) await sendConfirmation(email.data, form);
  await startSession(userId);
  redirect(destination(form));
}
