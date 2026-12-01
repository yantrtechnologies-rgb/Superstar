import { createHash, randomBytes } from 'node:crypto';
import { prisma } from './client';

/**
 * Hands a browser sign-in over to the Superstar mobile app. Google (and other providers) refuse to sign in inside an
 * app's web view, so the app opens the phone's browser, the person signs in there, and the browser returns a one-time
 * code to the app through its own link scheme. The code only works together with the secret "verifier" the app
 * generated before opening the browser (the browser only ever saw its SHA-256 "challenge"), so another app that
 * intercepts the link cannot use it. Codes last two minutes and work once.
 */
const prefix = 'app-handoff:';
const sha = (value: string) => createHash('sha256').update(value).digest('base64url');
export const appLoginChallenge = /^[A-Za-z0-9_-]{43}$/;

export async function createAppLoginCode(userId: string, challenge: string) {
  if (!appLoginChallenge.test(challenge)) throw new Error('Invalid challenge');
  const code = randomBytes(32).toString('base64url');
  await prisma.verificationToken.create({
    data: { identifier: `${prefix}${userId}:${challenge}`, token: sha(code), expires: new Date(Date.now() + 2 * 60_000) },
  });
  return code;
}

/** Returns the user the code signs in, or null. The code is used up either way. */
export async function redeemAppLoginCode(code: string, verifier: string) {
  if (!appLoginChallenge.test(code) || !appLoginChallenge.test(verifier)) return null;
  const token = sha(code);
  const row = await prisma.verificationToken.findUnique({ where: { token } });
  if (!row || !row.identifier.startsWith(prefix)) return null;
  await prisma.verificationToken.deleteMany({ where: { token } });
  const [userId, challenge] = row.identifier.slice(prefix.length).split(':');
  if (!userId || row.expires <= new Date() || challenge !== sha(verifier)) return null;
  return userId;
}
