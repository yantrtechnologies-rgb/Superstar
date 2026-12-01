import { createHash } from 'node:crypto';
import { prisma } from './client';

/**
 * Fixed-window rate limits stored in Postgres, for the website's unauthenticated actions (sign-in emails, password
 * attempts). One atomic upsert per check; keys are hashed so no email or IP address is stored in clear.
 * Returns true when the action is allowed (and counts it), false when the limit is reached.
 */
export async function consumeRateLimit(scope: string, subject: string, limit: number, windowSeconds: number) {
  const windowMs = windowSeconds * 1000;
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const key = `${scope}:${createHash('sha256').update(subject.trim().toLowerCase()).digest('hex').slice(0, 40)}`;
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "rate_limits" ("key", "window_start", "count") VALUES (${key}, ${windowStart}, 1)
    ON CONFLICT ("key", "window_start") DO UPDATE SET "count" = "rate_limits"."count" + 1
    RETURNING "count"`;
  // Old windows are useless after they end; clear them now and then.
  if (Math.random() < 0.01) {
    await prisma.$executeRaw`DELETE FROM "rate_limits" WHERE "window_start" < ${new Date(Date.now() - 2 * 86_400_000)}`.catch(() => undefined);
  }
  return Number(rows[0]?.count ?? 1) <= limit;
}

/** Limits for emails Superstar sends to an address someone typed (sign-in links, sign-up confirmations). */
export async function allowSignInEmail(email: string, ip: string | null) {
  const perAddress = await consumeRateLimit('email-addr', email, 5, 15 * 60);
  const perIp = ip ? await consumeRateLimit('email-ip', ip, 20, 60 * 60) : true;
  return perAddress && perIp;
}

/** Limits for password attempts: per address from one IP, and per IP across addresses. */
export async function allowPasswordAttempt(email: string, ip: string | null) {
  const perIp = ip ? await consumeRateLimit('pw-ip', ip, 30, 15 * 60) : true;
  const perPair = await consumeRateLimit('pw-pair', `${email}|${ip ?? 'unknown'}`, 6, 15 * 60);
  return perIp && perPair;
}
