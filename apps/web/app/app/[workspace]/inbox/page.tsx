import { canWritePosts, commentInbox, type InboxComment } from '@cadencedesk/data';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../lib/require-user';
import { replyAction } from './actions';
import type { Translate } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

export const dynamic = 'force-dynamic';

const networkNames = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube' } as const;
const whenFormat = (t: Translate) => new Intl.DateTimeFormat(t.language === 'en' ? 'en-IN' : t.locale, { dateStyle: 'medium', timeStyle: 'short' });

async function ReplyForm({ workspace, destinationId, commentId, author }: { workspace: string; destinationId: string; commentId: string; author: string }) {
  const t = await getT();
  return (
    <details className="inbox-reply">
      <summary>{t('Reply')}</summary>
      <form action={replyAction} className="identity-form">
        <input type="hidden" name="workspace" value={workspace} />
        <input type="hidden" name="destinationId" value={destinationId} />
        <input type="hidden" name="commentId" value={commentId} />
        <label htmlFor={`reply-${commentId}`}>{t('Reply to {author}', { author })}</label>
        <textarea id={`reply-${commentId}`} name="message" rows={3} maxLength={2000} required />
        <button type="submit" className="primary">{t('Send reply')}</button>
      </form>
    </details>
  );
}

async function Comment({ comment, children }: { comment: InboxComment; children?: ReactNode }) {
  const t = await getT();
  return (
    <div className="inbox-comment">
      <p className="inbox-meta"><strong>{comment.author}</strong>{comment.createdAt && <> · <time dateTime={comment.createdAt}>{whenFormat(t).format(new Date(comment.createdAt))}</time></>}</p>
      <p className="inbox-text">{comment.text || <em>{t('(no text)')}</em>}</p>
      {children}
    </div>
  );
}

export default async function Inbox({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ status?: string; message?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status, message }] = await Promise.all([params, searchParams]);
  const membership = await getMembership(user.id, workspace);
  if (!membership) notFound();
  const canReply = canWritePosts(membership.role);
  const posts = await commentInbox(user.id, workspace);
  const total = posts.reduce((n, p) => n + p.comments.length + p.comments.reduce((m, c) => m + c.replies.length, 0), 0);

  return (
    <>
      <h1>{t('Inbox')}</h1>
      <p>{t('Comments on posts you published from Superstar in the last 30 days, from Facebook Pages, Instagram and YouTube. Replies are posted as your Page, account or channel.')}</p>
      {status === 'replied' && <p role="status">{t('Reply posted.')}</p>}
      {status === 'invalid' && <p role="status" className="status-error">{t('Write a reply first.')}</p>}
      {status === 'error' && message && <p role="status" className="status-error">{t(message)}</p>}
      <p className="muted-line">
        {posts.length > 0 && `${total === 1
          ? posts.length === 1 ? t('1 comment across 1 post.') : t('1 comment across {posts} posts.', { posts: posts.length })
          : posts.length === 1 ? t('{comments} comments across 1 post.', { comments: total }) : t('{comments} comments across {posts} posts.', { comments: total, posts: posts.length })} `}
        {t('LinkedIn, X and Telegram comments aren\'t available yet: those networks don\'t let apps like Superstar read them without extra approval.')}
        {' '}<Link href={`/app/${workspace}/inbox`}>{t('Refresh')}</Link>
      </p>
      {!posts.length && (<section className="panel"><p>{t('No published Facebook, Instagram or YouTube posts in the last 30 days. Publish a post, and its comments will show up here.')}</p></section>)}
      <ul className="inbox-list">
        {posts.map((post) => (
          <li key={post.destinationId} className="inbox-post">
            <header>
              <span className="channel-avatar" data-provider={post.provider} aria-hidden="true">{networkNames[post.provider].slice(0, 1)}</span>
              <div>
                <strong>{post.channelName}</strong> <span className="muted-line">· {networkNames[post.provider]}{post.publishedAt && <> · {whenFormat(t).format(new Date(post.publishedAt))}</>}</span>
                <p className="inbox-excerpt">{post.excerpt || <em>{t('(media post)')}</em>}</p>
              </div>
              {post.permalink && <a href={post.permalink} target="_blank" rel="noreferrer">{t('View post')}</a>}
            </header>
            {post.error ? <p className="status-error" role="status">{t(post.error)}</p>
              : post.comments.length === 0 ? <p className="muted-line">{t('No comments yet.')}</p>
              : post.comments.map((comment) => (
                <Comment key={comment.id} comment={comment}>
                  {comment.replies.length > 0 && (<div className="inbox-replies">
                      {comment.replies.map((reply) => <Comment key={reply.id} comment={reply} />)}
                    </div>)}
                  {canReply && <ReplyForm workspace={workspace} destinationId={post.destinationId} commentId={comment.id} author={comment.author} />}
                </Comment>
              ))}
          </li>
        ))}
      </ul>
    </>
  );
}
