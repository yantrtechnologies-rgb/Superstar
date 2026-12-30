import { canWritePosts, listChannels, listPosts } from '@cadencedesk/data';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../lib/require-user';
import { getT } from '../../../lib/i18n-server';

export default async function WorkspaceHome({ params }: { params: Promise<{ workspace: string }> }) {
  const t = await getT();
  const user = await requireUser();
  const { workspace } = await params;
  const membership = await getMembership(user.id, workspace);
  if (!membership) notFound();
  const [channels, posts] = await Promise.all([listChannels(user.id, workspace), listPosts(user.id, workspace)]);
  const now = new Date();
  const upcoming = posts.filter((post) => post.scheduledAt && post.scheduledAt > now)
    .sort((a, b) => a.scheduledAt!.getTime() - b.scheduledAt!.getTime());
  const drafts = posts.filter(({ state }) => state === 'DRAFT' || state === 'IN_REVIEW').length;
  const published = posts.filter(({ destinations }) => destinations.some(({ state }) => state === 'PUBLISHED')).length;
  const format = new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: membership.workspace.timeZone });
  const base = `/app/${workspace}`;
  return (
    <>
      <header className="page-header">
        <div>
          <h1>{membership.workspace.name}</h1>
          <p>{t('Welcome back · {role} · {timeZone}', { role: t(membership.role.toLowerCase()), timeZone: membership.workspace.timeZone })}</p>
        </div>
      </header>
      <div className="stat-grid">
        <div className="stat-card"><span>{t('Connected channels')}</span><strong>{channels.length}</strong></div>
        <div className="stat-card"><span>{t('Upcoming posts')}</span><strong>{upcoming.length}</strong></div>
        <div className="stat-card"><span>{t('Drafts and in review')}</span><strong>{drafts}</strong></div>
        <div className="stat-card"><span>{t('Published')}</span><strong>{published}</strong></div>
      </div>
      <div className="quick-grid">
        {canWritePosts(membership.role) && (<Link className="card-link featured" href={`${base}/posts/new`}><strong>{t('Create a post')}</strong><span>{t('Write once, pick channels, then schedule or send for review.')}</span></Link>)}
        <Link className="card-link" href={`${base}/calendar`}><strong>{t('Open the calendar')}</strong><span>{t('See everything planned this week or month.')}</span></Link>
        <Link className="card-link" href={`${base}/channels`}><strong>{channels.length ? t('Manage channels') : t('Connect your first channel')}</strong><span>{t('Facebook, Instagram, LinkedIn, YouTube, X and more.')}</span></Link>
        <Link className="card-link" href={`${base}/studio`}><strong>{t('AI Studio')}</strong><span>{t('Draft copy and generate visuals for your next campaign.')}</span></Link>
      </div>
      <section className="panel">
        <h2>{t('Coming up next')}</h2>
        {upcoming.length ? (<ul className="post-list">
            {upcoming.slice(0, 5).map((post) => (
              <li key={post.id}>
                <time dateTime={post.scheduledAt!.toISOString()}>{format.format(post.scheduledAt!)}</time>
                <p className="post-content">{post.revisions[0]?.content}</p>
                <p className="muted-line">{post.destinations.map(({ channel }) => channel.name).join(' · ')}</p>
              </li>
            ))}
          </ul>) : <p>{t('Nothing scheduled yet. <a>Create a post</a> and pick a time.', { a: (text) => <Link href={`${base}/posts/new`}>{text}</Link> })}</p>}
      </section>
    </>
  );
}
