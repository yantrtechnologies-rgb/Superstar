import { getProvider, reviewPreview } from '@cadencedesk/data';
import { notFound } from 'next/navigation';
import { reviewResponseAction } from './actions';
import { getT } from '../../../lib/i18n-server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Client review'), robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
}

export default async function ClientReview({ params, searchParams }: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const t = await getT();
  const [{ token }, { status }] = await Promise.all([params, searchParams]);
  const review = await reviewPreview(token);
  if (!review) notFound();
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>{t('Client review')}</h1>
      <p>{t('{workspaceName} · Revision {revision}', { workspaceName: review.workspaceName, revision: review.revision })}</p>
      <article className="review-preview">
        <p className="post-content">{review.content}</p>
        {review.thread.map((item, index) => (
          <div key={index}>
            <p>{index ? t('Follow-up {number} · {minutes} minutes after the previous follow-up', { number: index + 1, minutes: item.delayMinutes }) : t('Follow-up 1 · {minutes} minutes after publication', { minutes: item.delayMinutes })}</p>
            <p className="post-content">{item.content}</p>
          </div>
        ))}
        {review.asset && <img src={`/review/${token}/image`} alt={t('Image attached to the draft')} />}
        <p>{review.channels.map(({ provider, name, visibility }) => `${getProvider(provider)?.name ?? provider} · ${name}${visibility ? ` (${visibility})` : ''}`).join(', ')}</p>
      </article>
      {review.comments.length > 0 && <section>
        <h2>{t('Feedback')}</h2>
        <ul className="review-comments">
          {review.comments.map((comment) => (
            <li key={comment.id}>{comment.action === 'APPROVE' ? t('Approved') : comment.action === 'CHANGES' ? t('Requested changes') : t('Client comment')}
              {comment.body && <p className="post-content">{comment.body}</p>}
            </li>
          ))}
        </ul>
      </section>}
      {status === 'invalid' && <p role="status">{t('Enter a comment for feedback or a change request. The revision must still be in review.')}</p>}
      {review.state === 'IN_REVIEW' ? (<form className="identity-form" action={reviewResponseAction}>
          <input type="hidden" name="token" value={token} />
          <label htmlFor="feedback">{t('Feedback')}</label>
          <textarea id="feedback" name="body" rows={4} maxLength={2000} />
          <button type="submit" name="decision" value="COMMENT">{t('Add comment')}</button>
          <button type="submit" name="decision" value="CHANGES">{t('Request changes')}</button>
          <button className="primary" type="submit" name="decision" value="APPROVE">{t('Approve revision')}</button>
        </form>) : <p role="status">{t('This revision is closed for review.')}</p>}
    </main>
  );
}
