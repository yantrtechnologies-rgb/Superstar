import { prisma } from '@cadencedesk/data';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { auth } from '../../../auth';
import { switchAccountAction } from '../../app/actions';
import { SubmitButton } from '../submit-button';
import { getT } from '../../../lib/i18n-server';

export const dynamic = 'force-dynamic';

/** Hides most of an address: the page can be opened by whoever holds the link. */
function masked(email: string) {
  const [name, domain] = email.split('@');
  return `${name!.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, name!.length - 2)))}@${domain}`;
}

/**
 * Where links in emails to one particular person land (workspace invitations, reminders). A browser often has someone
 * else signed in already; without this, the link would open under that other account. If the right person is signed
 * in, they go straight on; if nobody is, they sign in; if someone else is, they are asked to switch.
 */
export default async function LinkFor({ searchParams }: { searchParams: Promise<{ invite?: string; user?: string; next?: string }> }) {
  const t = await getT();
  const { invite, user, next } = await searchParams;
  // Only pages emailed and WhatsApp links point at: a workspace's Reminders page, or one post on its Posts page.
  const onward = next && /^\/app\/[a-z0-9-]{1,64}\/(reminders|posts(\?post=[0-9a-f-]{36})?)$/.test(next) ? next : '/app';
  const inviteId = z.uuid().safeParse(invite);
  const userId = z.uuid().safeParse(user);
  const intended = (inviteId.success
    ? (await prisma.invitation.findFirst({ where: { id: inviteId.data, acceptedAt: null, expiresAt: { gt: new Date() } }, select: { email: true } }))?.email
    : userId.success ? (await prisma.user.findUnique({ where: { id: userId.data }, select: { email: true } }))?.email : null)?.toLowerCase();
  const session = await auth().catch(() => null);
  const current = session?.user?.email?.toLowerCase();
  if (!current) redirect('/login');
  if (!intended || intended === current) redirect(onward);
  return (
    <main className="identity-shell">
      <Link href="/" className="wordmark">Superstar</Link>
      <h1>{t('This link is for another account')}</h1>
      <p>
        {t('The email was sent to {masked}, but this browser is signed in to Superstar as {current}.', { masked: <strong>{masked(intended)}</strong>, current: <strong>{current}</strong> })}
      </p>
      <form action={switchAccountAction} className="identity-form">
        <SubmitButton className="primary" pending={t('Signing out…')}>{t('Sign out and sign in as {masked}', { masked: masked(intended) })}</SubmitButton>
      </form>
      <p><Link href="/app">{t('Stay signed in as {current}', { current })}</Link></p>
    </main>
  );
}
