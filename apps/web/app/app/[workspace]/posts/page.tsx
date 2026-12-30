import {
  canApprovePosts, canWritePosts, dateToWorkspaceTime, getProvider, listChannels, listPosts, revisionMediaIds, revisionFormats, revisionOverrides, visibilityLabel, revisionThread,
} from '@cadencedesk/data';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../lib/require-user';
import { ReviewLinkForm } from './review-link-form';
import { revokeReviewLinkAction } from '../review-actions';
import { cancelPostAction, schedulePostAction } from '../publishing-actions';
import { MediaThumb, mediaTypes, PostMediaButtons, postMediaMessages } from '../post-media';
import { ApprovePanel, ChannelPicker } from '../post-approve';
import { postMediaJobs } from '@cadencedesk/data';
import { cancelDestinationAction, duplicateAction } from './composer-actions';
import { ShareButton } from './share-button';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

const messages: Record<string, string> = {
  saved: msg('Post updated.'),
  draft: msg('Draft saved.'),
  in_review: msg('Submitted for approval.'),
  'channel-canceled': msg('That channel was removed from the post. The other channels still publish.'),
  slot: msg('No shared time was available in the next five weeks. Change the channel posting slots or choose a time manually.'),
  invalid: msg('Check the text, time and selected destinations.'),
  provider: msg('Check destination text and attachment limits.'),
  image: msg('Use a PNG or JPEG up to 2 MiB. If the file is valid, ask your operator to check object storage.'),
  unavailable: msg('That action is unavailable. Check the post status, approval and your workspace access.'),
};

const filters = [
  ['', msg('All')], ['DRAFT', msg('Drafts')], ['IN_REVIEW', msg('Awaiting approval')], ['APPROVED', msg('Approved')], ['SCHEDULED', msg('Scheduled')],
  ['PUBLISHED', msg('Published')], ['FAILED', msg('Failed')], ['CANCELED', msg('Canceled')],
] as const;

/**
 * A post stays SCHEDULED in the database after it goes out, so the list derives what people expect to see:
 * Published once every channel is published, Failed when any channel failed, otherwise the stored state.
 */
function viewState(post: { state: string; destinations: { parentId: string | null; state: string }[] }) {
  if (post.state !== 'SCHEDULED') return post.state;
  const roots = post.destinations.filter(({ parentId }) => !parentId);
  if (roots.some(({ state }) => state === 'FAILED')) return 'FAILED';
  if (roots.length && roots.every(({ state }) => state === 'PUBLISHED' || state === 'CANCELED')
    && roots.some(({ state }) => state === 'PUBLISHED')) return 'PUBLISHED';
  return 'SCHEDULED';
}

function Hidden({ workspace, id, revision }: { workspace: string; id?: string; revision?: number }) {
  return (
    <>
      <input type="hidden" name="workspace" value={workspace} />
      {id && <input type="hidden" name="postId" value={id} />}
      {revision && <input type="hidden" name="revision" value={revision} />}
    </>
  );
}

export default async function Posts({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{ status?: string; state?: string; reason?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status, state, reason }] = await Promise.all([params, searchParams]);
  const membership = await getMembership(user.id, workspace);
  if (!membership) notFound();
  const [allPosts, channels, mediaJobs] = await Promise.all([listPosts(user.id, workspace), listChannels(user.id, workspace), postMediaJobs(user.id, workspace)]);
  const types = await mediaTypes(allPosts.flatMap((post) => post.revisions[0] ? revisionMediaIds(post.revisions[0]) : []));
  const posts = state ? allPosts.filter((post) => viewState(post) === state) : allPosts;
  const canWrite = canWritePosts(membership.role);
  const canApprove = canApprovePosts(membership.role);
  const earliestSchedule = dateToWorkspaceTime(new Date(Date.now() + 60_000), membership.workspace.timeZone);
  const format = new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: membership.workspace.timeZone });
  const base = `/app/${workspace}`;
  return (
    <>
      <header className="page-header">
        <div>
          <h1>{t('Posts')}</h1>
          <p>{t('Drafts, approvals and everything scheduled. Times shown in {timeZone}.', { timeZone: membership.workspace.timeZone })}</p>
        </div>
        {canWrite && <Link className="btn btn-primary" href={`${base}/posts/new`}>{t('+ Create post')}</Link>}
      </header>
      {status && (Object.hasOwn(messages, status) || Object.hasOwn(postMediaMessages, status)) && <p role="status">{t(messages[status] ?? postMediaMessages[status] ?? '')}{reason && status !== 'saved' ? ` ${t(reason)}` : ''}</p>}
      <nav className="segmented" aria-label={t('Filter posts')}>
        {filters.map(([value, label]) => (
          <Link key={label} href={value ? `?state=${value}` : '?'} aria-current={(state ?? '') === value ? 'page' : undefined}>
            {t(label)} <small>{value ? allPosts.filter((post) => viewState(post) === value).length : allPosts.length}</small>
          </Link>
        ))}
      </nav>
      {posts.length ? <ul className="post-list">{posts.map((post) => {
        const fields = { workspace, id: post.id, revision: post.revision };
        const latest = post.revisions[0];
        const overrides = latest ? revisionOverrides(latest.overrides) : {};
        const formats = latest ? revisionFormats(latest.formats) : {};
        const thread = latest ? revisionThread(latest) : [];
        const mediaIds = latest ? revisionMediaIds(latest) : [];
        const editable = canWrite && ['DRAFT', 'IN_REVIEW', 'APPROVED'].includes(post.state);
        const roots = post.destinations.filter(({ parentId }) => !parentId);
        return (
          <li key={post.id}>
            <article id={`post-${post.id}`}>
              <h2 className="post-head">
                <span className={'badge ' + (({ SCHEDULED: 'badge-ok', PUBLISHED: 'badge-ok', APPROVED: 'badge-ok', IN_REVIEW: 'badge-warn', FAILED: 'badge-bad', CANCELED: 'badge-bad' } as Record<string, string>)[viewState(post)] ?? 'badge-muted')}>{viewState(post) === 'IN_REVIEW' ? t('awaiting approval') : t(viewState(post).toLowerCase())}</span><span className="sr-only"> · </span><small>{t('Revision {revision}', { revision: post.revision })}</small>
                {post.repeatEveryDays && <small>{post.repeatEveryDays === 1 ? t('· repeats every day') : t('· repeats every {count} days', { count: post.repeatEveryDays })}</small>}
                {post.tags.map(({ tag }) => <span key={tag.id} className="chip static" style={{ ['--tag' as string]: tag.color }}>{tag.name}</span>)}
              </h2>
              {post.scheduledAt && <p><time dateTime={post.scheduledAt.toISOString()}>{format.format(post.scheduledAt)}</time></p>}
              <p className="post-content">{latest?.content}</p>
              {post.aiNote && (<details className="ai-note" open={post.state === 'IN_REVIEW' || post.state === 'DRAFT'}>
                  <summary>{t('✨ AI suggestions')}</summary>
                  <p style={{ whiteSpace: 'pre-line' }}>{post.aiNote}</p>
                </details>)}
              {Object.keys(overrides).length > 0 && (<details>
                  <summary>{Object.keys(overrides).length === 1 ? t('Custom text for 1 channel') : t('Custom text for {count} channels', { count: Object.keys(overrides).length })}</summary>
                  <ul className="review-comments">
                    {Object.entries(overrides).map(([id, text]) => (
                      <li key={id}><strong>{channels.find((channel) => channel.id === id)?.name ?? t('Channel')}</strong><p className="post-content">{text}</p></li>
                    ))}
                  </ul>
                </details>)}
              {mediaIds.length > 0 && (<div className="media-strip small">
                  {mediaIds.slice(0, 6).map((id) => <MediaThumb key={id} src={`${base}/media/${id}`} type={types.get(id)} />)}
                </div>)}
              {canWrite && <PostMediaButtons workspace={workspace} postId={post.id} state={post.state} jobs={mediaJobs.get(post.id) ?? []} back="posts" />}
              {thread.length > 0 && (<details>
                  <summary>{thread.length === 1 ? t('Thread · 1 item') : t('Thread · {count} items', { count: thread.length })}</summary>
                  <ol className="review-comments">
                    {thread.map((item, index) => <li key={index}><span className="muted-line">{t('after {delayMinutes} min', { delayMinutes: item.delayMinutes })}</span><p className="post-content">{item.content}</p></li>)}
                  </ol>
                </details>)}
              {latest?.channelIds.length ? (<p className="muted-line">{t('Channels: {list}', { list: channels.filter(({ id }) => latest.channelIds.includes(id)).map(({ id, name, provider }) => {
                  const visibility = visibilityLabel(provider, formats[id]);
                  return visibility ? `${name} (${t(visibility)})` : name;
                }).join(', ') })}</p>) : null}

              <div className="post-actions">
                {editable && <Link className="btn" href={`${base}/posts/${post.id}/edit`}>{t('Edit')}</Link>}
                {canWrite && (<form action={duplicateAction}><Hidden workspace={workspace} id={post.id} /><button type="submit" className="btn">{t('Duplicate')}</button></form>)}
                {canWrite && roots.some(({ state: s }) => s === 'SCHEDULED') && (<form action={cancelPostAction}><Hidden {...fields} /><button type="submit" className="btn">{t('Cancel all pending')}</button></form>)}
              </div>

              {canApprove && post.state === 'IN_REVIEW' && (<ApprovePanel workspace={workspace} postId={post.id} revision={post.revision} channels={channels}
                  checked={latest?.channelIds ?? []} back="posts" earliest={earliestSchedule} timeZone={membership.workspace.timeZone} />)}
              {canWrite && post.state === 'IN_REVIEW' && (<ReviewLinkForm key={post.revision} workspace={workspace} postId={post.id} revision={post.revision} />)}
              {canWrite && post.reviewLinks.some((link) => link.revision === post.revision && !link.revokedAt && link.expiresAt > new Date()) && (<ul className="workspaces-list" aria-label={t('Review links')}>
                  {post.reviewLinks.filter((link) => link.revision === post.revision && !link.revokedAt && link.expiresAt > new Date()).map((link) => (
                    <li key={link.id}>
                      <span>{t('Revision {revision} · Expires {date}', { revision: link.revision, date: link.expiresAt.toISOString().slice(0, 10) })}</span>
                      <form action={revokeReviewLinkAction}>
                        <input type="hidden" name="workspace" value={workspace} />
                        <input type="hidden" name="linkId" value={link.id} />
                        <button type="submit">{t('Revoke review link')}</button>
                      </form>
                    </li>
                  ))}
                </ul>)}
              {post.editorialComments.length > 0 && (<ul className="review-comments" aria-label={t('Client feedback')}>
                  {post.editorialComments.map((comment) => (
                    <li key={comment.id}>
                      <span>{t('Revision {revision} · {value}', { revision: comment.revision, value: comment.action === 'APPROVE' ? t('Client approved')
                        : comment.action === 'CHANGES' ? t('Client requested changes') : t('Client comment') })}</span>
                      {comment.body && <p className="post-content">{comment.body}</p>}
                    </li>
                  ))}
                </ul>)}
              {canWrite && post.state === 'APPROVED' && (channels.length ? (<form action={schedulePostAction} className="identity-form schedule-panel">
                  <Hidden {...fields} />
                  <h3>{t('Schedule')}</h3>
                  {/* A post approved for certain channels can go to any of them; one approved without channels can go anywhere. */}
                  <ChannelPicker idPrefix={`schedule-${post.id}`}
                    channels={latest?.channelIds.length ? channels.filter(({ id }) => latest.channelIds.includes(id)) : channels}
                    checked={latest?.channelIds ?? []} />
                  <input type="hidden" name="timeZone" value={membership.workspace.timeZone} />
                  <label htmlFor={`due-${post.id}`}>{t('Schedule date and time ({timeZone})', { timeZone: membership.workspace.timeZone })}</label>
                  <input type="datetime-local" id={`due-${post.id}`} name="dueAt" min={earliestSchedule} />
                  <div className="post-actions">
                    <button type="submit" name="mode" value="schedule" className="btn btn-primary">{t('Schedule post')}</button>
                    <button type="submit" name="mode" value="next" className="btn">{t('Use next shared slot')}</button>
                    <button type="submit" name="mode" value="now" className="btn">{t('Publish now')}</button>
                  </div>
                </form>) : <Link href={`${base}/channels`}>{t('Connect a channel to schedule this post')}</Link>)}
              {post.destinations.length > 0 && (<ul className="workspaces-list">
                  {post.destinations.map((destination) => (
                    <li key={destination.id}>
                      <span>{destination.channel.name} · {t(destination.state.toLowerCase())}{destination.parentId ? ` ${t('· thread item {max}', { max: Math.max(1, destination.threadIndex) })}` : ''}</span>
                      {destination.error && <p>{t(destination.error)}</p>}
                      {destination.permalink && <a href={destination.permalink} target="_blank" rel="noreferrer">{t('Open in {name}', { name: t(getProvider(destination.channel.provider)?.name ?? msg('provider')) })}</a>}
                      {destination.permalink && <ShareButton url={destination.permalink} title={t('Our post on {name}', { name: destination.channel.name })} />}
                      {canWrite && !destination.parentId && destination.state === 'SCHEDULED' && roots.length > 1 && (<form action={cancelDestinationAction}>
                          <input type="hidden" name="workspace" value={workspace} />
                          <input type="hidden" name="destinationId" value={destination.id} />
                          <button type="submit" className="btn">{t('Remove this channel')}</button>
                        </form>)}
                    </li>
                  ))}
                </ul>)}
            </article>
          </li>
        );
      })}</ul> : (<section className="panel">
          <p>{state ? t('No posts in this view.') : t('No posts yet.')} {canWrite && <Link href={`${base}/posts/new`}>{t('Create your first post')}</Link>}</p>
        </section>)}
    </>
  );
}
