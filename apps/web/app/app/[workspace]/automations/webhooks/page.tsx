import { canManageTeam, listWebhooks, webhookConfigured } from '@cadencedesk/data';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../../lib/require-user';
import { toggleWebhookAction } from './actions';
import { WebhookSecretForm } from './secret-form';
import { msg } from '../../../../../lib/i18n';
import { getT } from '../../../../../lib/i18n-server';

const messages: Record<string, string> = {
  enabled: msg('Webhook enabled for new publications.'),
  paused: msg('Webhook paused. Queued deliveries were skipped.'),
  invalid: msg('This subscription is unavailable.'),
};

export default async function Webhooks({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ status?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status }] = await Promise.all([params, searchParams]);
  const membership = await getMembership(user.id, workspace);
  if (!membership || !canManageTeam(membership.role)) notFound();
  const subscriptions = await listWebhooks(user.id, workspace);
  const configured = webhookConfigured();
  const format = new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: membership.workspace.timeZone });
  return (
    <>
      <Link href={`/app/${workspace}/automations`}>{t('Back to automations')}</Link>
      <h1>{t('Outbound webhooks')}</h1>
      <p>{t('Send a signed {code} event when a destination confirms publication. YouTube posts do not send webhooks.', { code: <code>post.published</code> })}</p>
      {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}</p>}
      {configured ? <WebhookSecretForm workspace={workspace} /> : <p>{t('Ask your operator to configure approved endpoints and signing.')}</p>}
      {subscriptions.some(({ deliveries }) => deliveries.some(({ state }) => state === 'QUEUED' || state === 'SENDING')) &&
        <Link href={`/app/${workspace}/automations/webhooks?status=refresh`}>{t('Check delivery status')}</Link>}
      {subscriptions.length ? <ul className="post-list">{subscriptions.map((subscription) => (
        <li key={subscription.id}>
          <article>
            <h2>{subscription.name}</h2>
            <p>{subscription.endpoint}</p>
            <p>{subscription.enabled ? t('Enabled') : t('Paused')}</p>
            {configured && <WebhookSecretForm workspace={workspace} id={subscription.id} />}
            <form action={toggleWebhookAction}>
              <input type="hidden" name="workspace" value={workspace} />
              <input type="hidden" name="id" value={subscription.id} />
              <input type="hidden" name="enabled" value={subscription.enabled ? 'no' : 'yes'} />
              <button type="submit">{subscription.enabled ? t('Pause webhook') : t('Enable webhook')}</button>
            </form>
            {subscription.deliveries.length > 0 && <ul className="workspaces-list" aria-label={t('Recent deliveries')}>
              {subscription.deliveries.map((delivery) => (
                <li key={delivery.id}>
                  <time dateTime={delivery.createdAt.toISOString()}>{format.format(delivery.createdAt)}</time>
                  <span>{t('{state} · {attemptsCount} attempts', { state: t(delivery.state.toLowerCase()), attemptsCount: delivery.attemptsCount })}</span>
                  {delivery.statusCode && <span>{t('HTTP {statusCode}', { statusCode: delivery.statusCode })}</span>}
                  {delivery.state === 'QUEUED' && delivery.attemptsCount > 0 &&
                    <span>{t('Next attempt {nextAttemptAt}', { nextAttemptAt: format.format(delivery.nextAttemptAt) })}</span>}
                  {delivery.error && <p>{t(delivery.error)}</p>}
                </li>
              ))}
            </ul>}
          </article>
        </li>
      ))}</ul> : <p>{t('No webhook subscriptions yet.')}</p>}
    </>
  );
}
