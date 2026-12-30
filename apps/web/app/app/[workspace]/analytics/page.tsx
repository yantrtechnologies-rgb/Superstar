import { canWritePosts, getProvider, resultProviders, workspaceMetrics, workspacePostResults } from '@cadencedesk/data';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getMembership, requireUser } from '../../../../lib/require-user';
import { refreshMetricAction } from './actions';
import { PostResults } from './post-results';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

const messages: Record<string, string> = {
  queued: msg('Refresh queued. Open the latest results to check progress.'),
  recent: msg('A refresh already ran in the current five-minute window.'),
  results: msg('Results refreshed.'),
  'results-recent': msg('Results are already up to date. You can refresh again in five minutes.'),
  unavailable: msg('This channel cannot be refreshed from your account.'),
};

export default async function Analytics({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ days?: string; status?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { days, status }] = await Promise.all([params, searchParams]);
  const membership = await getMembership(user.id, workspace);
  if (!membership) notFound();
  const windowDays = days === '7' || days === '90' ? Number(days) : 30;
  const start = new Date(Date.now() - windowDays * 86_400_000);
  const [channels, results] = await Promise.all([workspaceMetrics(user.id, workspace, start), workspacePostResults(user.id, workspace, start)]);
  const hasResults = (provider: string) => (resultProviders as readonly string[]).includes(provider);
  const date = new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: membership.workspace.timeZone });
  const number = new Intl.NumberFormat(t.locale);
  return (
    <>
      <h1>{t('Analytics')}</h1>
      <form className="identity-form" method="get">
        <label htmlFor="days">{t('Date range')}</label>
        <select id="days" name="days" defaultValue={windowDays}>
          <option value={7}>{t('Last 7 days')}</option>
          <option value={30}>{t('Last 30 days')}</option>
          <option value={90}>{t('Last 90 days')}</option>
        </select>
        <button type="submit">{t('Apply date range')}</button>
      </form>
      {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}</p>}
      {channels.some(({ metricJobs }) => metricJobs[0]?.state === 'QUEUED') &&
        <Link href={`/app/${workspace}/analytics?days=${windowDays}`}>{t('Check refresh status')}</Link>}
      {channels.some(({ provider }) => hasResults(provider)) &&
        <PostResults rows={results} workspace={workspace} days={windowDays} date={date} canRefresh={canWritePosts(membership.role)} />}
      {channels.length > 0 && <h2>{t('Channels')}</h2>}
      {channels.length ? <ul className="post-list">{channels.map((channel) => {
        const supported = channel.provider === 'telegram';
        const history = channel.snapshots;
        const latest = history[0];
        const job = channel.metricJobs[0];
        return (
          <li key={channel.id}>
            <article>
              <h3>{channel.name}</h3>
              <p>{getProvider(channel.provider)?.name ?? channel.provider}</p>
              {supported ? (<>
                  <p>{latest ? t('Members · {count}', { count: number.format(latest.count) }) : t('Members · Unavailable for this date range')}</p>
                  {job?.state === 'QUEUED' && <p>{t('Refresh queued')}</p>}
                  {job?.state === 'UNAVAILABLE' && <p>{t(job.error ?? '')}</p>}
                  {history.length > 0 && (<ul className="workspaces-list">{history.map((snapshot) => (
                      <li key={snapshot.id}>
                        <time dateTime={snapshot.observedAt.toISOString()}>{date.format(snapshot.observedAt)}</time>
                        <span>{t('{count} members', { count: number.format(snapshot.count) })}</span>
                      </li>
                    ))}</ul>)}
                  {canWritePosts(membership.role) && (<form action={refreshMetricAction}>
                      <input type="hidden" name="workspace" value={workspace} />
                      <input type="hidden" name="channelId" value={channel.id} />
                      <button type="submit">{t('Refresh member count')}</button>
                    </form>)}
                </>) : <p>{hasResults(channel.provider) ? t('See this channel’s posts under Post results.') : t('Metrics are unavailable for this provider.')}</p>}
            </article>
          </li>
        );
      })}</ul> : <p>{t('Connect channels to see their metric coverage.')}</p>}
    </>
  );
}
