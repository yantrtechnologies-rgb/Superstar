import { aiKinds, aiQuote, canWritePosts, studioHistory } from '@cadencedesk/data';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../lib/require-user';
import { cancelGenerationAction, generateAction } from './actions';
import { VideoStudio } from './video-studio';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

const messages: Record<string, string> = {
  saved: msg('Studio updated.'),
  asset: msg('Choose a valid MP4 no larger than 20 MiB, or ask your operator to check object storage.'),
  balance: msg('This workspace has insufficient credits for that generation.'),
  quote: msg('The credit quote changed. Review the displayed price before submitting again.'),
  config: msg('Ask your operator to configure the AI provider and credit quote.'),
  invalid: msg('Check the prompt, job status and your workspace access.'),
};

const jobLabels = { TEXT: msg('Social copy'), IMAGE: msg('Image'), CLIP: msg('Clip'), TRANSCRIBE: msg('Transcript'), VIDEO: msg('Video') };
const cards = {
  TEXT: { title: msg('Generate social copy'), field: msg('Copy brief or text to revise'), hint: msg('Ready in a few seconds.') },
  IMAGE: { title: msg('Generate image'), field: msg('Describe the image'), hint: msg('Square image, ready in under a minute.') },
  VIDEO: { title: msg('Generate video'), field: msg('Describe the video: subject, setting, action, style'), hint: msg('Short vertical video (about 8 seconds, 9:16) with sound. Takes 2 to 5 minutes.') },
} as const;

export default async function Studio({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ status?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status }] = await Promise.all([params, searchParams]);
  const [membership, history] = await Promise.all([getMembership(user.id, workspace), studioHistory(user.id, workspace)]);
  if (!membership || !history) notFound();
  const canWrite = canWritePosts(membership.role);
  return (
    <>
      <h1>{t('AI Studio')}</h1>
      <p>{t('{available} credits available', { available: new Intl.NumberFormat(t.locale).format(history.available) })}<span className="web-purchase"> · <Link href={`/app/${workspace}/billing`}>{t('Buy credits')}</Link></span></p>
      {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}</p>}
      {canWrite && <ul className="post-list">{aiKinds.map((kind) => {
        const quote = aiQuote(kind);
        const label = t(cards[kind].title);
        return <li key={kind}>
          <article>
            <h2>{label}</h2>
            {quote ? (<form action={generateAction} className="identity-form">
                <input type="hidden" name="workspace" value={workspace} />
                <input type="hidden" name="kind" value={kind} />
                <input type="hidden" name="credits" value={quote.credits} />
                <input type="hidden" name="requestId" value={randomUUID()} />
                <label htmlFor={'prompt-' + kind}>{t(cards[kind].field)}</label>
                <textarea id={'prompt-' + kind} name="prompt" rows={4} maxLength={4000} required />
                <p className="muted-line">{t(cards[kind].hint)}</p>
                <button type="submit" disabled={history.available < quote.credits}>{t('{label} · {credits} credits', { label, credits: quote.credits })}</button>
                {history.available < quote.credits && <p className="muted-line">{t('Not enough credits.')}<span className="web-purchase"> <Link href={`/app/${workspace}/billing`}>{t('Buy credits')}</Link></span></p>}
              </form>) : <p>{t('Operator configuration is required for this generation type.')}</p>}
          </article>
        </li>;
      })}</ul>}
      <VideoStudio workspace={workspace} videos={history.videos} canWrite={canWrite} />
      <h2>{t('Job history')}</h2>
      {history.jobs.some(({ state }) => state === 'QUEUED' || state === 'RUNNING') &&
        <Link href={`/app/${workspace}/studio?status=refresh`}>{t('Check job status')}</Link>}
      {history.jobs.length ? <ul className="post-list">{history.jobs.map((job) => (
        <li key={job.id}>
          <article>
            <h2>{t(jobLabels[job.kind])} · {t(job.state.toLowerCase())}</h2>
            <p className="post-content">{job.prompt}</p>
            {job.kind === 'CLIP' && <p>{t('{startSecond}s start · {durationSeconds}s duration', { startSecond: job.startSecond, durationSeconds: job.durationSeconds })}</p>}
            {job.credits > 0 && <p>{t('{credits} credits', { credits: job.credits })}</p>}
            {job.outputText && <div className="identity-form">
              <label htmlFor={'output-' + job.id}>{job.kind === 'TRANSCRIBE' ? t('Transcript') : t('Generated copy')}</label>
              <textarea id={'output-' + job.id} rows={5} readOnly value={job.outputText} />
            </div>}
            {job.assetId && <a href={`/app/${workspace}/studio/assets/${job.assetId}`}>{job.kind === 'CLIP' ? t('Download clip') : job.kind === 'VIDEO' ? t('Download generated video') : t('Download generated image')}</a>}
            {job.error && <p>{t(job.error)}</p>}
            {job.state === 'QUEUED' && canWrite && <form action={cancelGenerationAction}>
              <input type="hidden" name="workspace" value={workspace} />
              <input type="hidden" name="id" value={job.id} />
              <button type="submit">{job.kind === 'CLIP' || job.kind === 'TRANSCRIBE' ? t('Cancel queued job') : t('Cancel queued generation')}</button>
            </form>}
          </article>
        </li>
      ))}</ul> : <p>{t('No generations yet.')}</p>}
      <h2>{t('Credit activity')}</h2>
      {history.entries.length ? <ul className="workspaces-list">{history.entries.map((entry) => (
        <li key={entry.id}><span>{t(entry.kind.toLowerCase())}</span><span>{entry.delta > 0 ? '+' : ''}{entry.delta}</span></li>
      ))}</ul> : <p>{t('No credit activity yet.')}</p>}
    </>
  );
}
