import { postMediaJobs, aiQueue, aiQueueTabs, type AiQueueTab, aiQuote, canApprovePosts, canManageTeam, feedPresets, canWritePosts, dateToWorkspaceTime, listChannels, listRssRules, rssConfigured } from '@cadencedesk/data';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../lib/require-user';
import { ApprovePanel } from '../post-approve';
import { MediaThumb, mediaTypes, PostMediaButtons, postMediaMessages } from '../post-media';
import { addFeedAction, resumeAllFeedsAction, runFeedAction, stopAllFeedsAction, toggleFeedAction } from './actions';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

const messages: Record<string, string> = {
  saved: msg('Feeds saved. Click Run now on a feed to fetch the newest items; after that each feed is checked every 15 minutes.'),
  'no-feed': msg('Pick at least one source, or tick "My own feed link" and paste a link.'),
  'no-custom': msg('You ticked "My own feed link" but the link box is empty.'),
  stopped: msg('All automations are stopped. No feeds are checked and no AI credits are used until you resume.'),
  resumed: msg('Automations resumed. Every feed checks for new items now, then every 15 minutes.'),
  queued: msg('Run requested. Repeated requests in the same five-minute window use the same run.'),
  allowlist: msg('That feed address was not accepted. Use a public https:// feed address, for example https://example.com/feed.'),
  invalid: msg('Check the rule, input and your workspace access.'),
  approved: msg('Done. The post is approved; if you chose post now or a time, it is in Approved & posted and on the Posts page.'),
  unavailable: msg('That could not be done.'),
  provider: msg('This post does not suit one of the chosen channels.'),
  slot: msg('No free posting slot was found for those channels. Pick a time instead, or add posting slots on the Channels page.'),
  'plan-limit': msg('Your plan limit was reached. Upgrade on the Billing page.'),
  image: msg('An attached file is not available. Remove it or create a new AI image.'),
  ...postMediaMessages,
};

const tabHelp: Record<AiQueueTab, string> = {
  queued: msg('New articles waiting for the AI writer. Each feed sends up to 3 at a time, every 15 minutes.'),
  writing: msg('The AI is reading these articles and writing posts right now. This usually takes under a minute.'),
  awaiting: msg('Posts the AI wrote for you. Read the suggestions, edit if needed, then approve.'),
  approved: msg('Posts you approved: scheduled, posted, or waiting for you to pick a time on the Posts page.'),
  skipped: msg('Articles the AI judged not to be about your topic. No post was written.'),
  failed: msg('Articles the AI could not finish. Credits for these were returned.'),
};

export default async function Automations({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ status?: string; tab?: string; reason?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status, tab: rawTab, reason }] = await Promise.all([params, searchParams]);
  const [membership, rules, channels, queue] = await Promise.all([
    getMembership(user.id, workspace), listRssRules(user.id, workspace), listChannels(user.id, workspace), aiQueue(user.id, workspace),
  ]);
  if (!membership) notFound();
  const tab = aiQueueTabs.find(({ id }) => id === rawTab)?.id ?? null;
  const nav = (
    <nav className="segmented" aria-label={t('Automation views')}>
      <Link href="?" aria-current={!tab ? 'page' : undefined}>{t('Feeds')} <small>{rules.length}</small></Link>
      {aiQueueTabs.map(({ id, label }) => (
        <Link key={id} href={`?tab=${id}`} aria-current={tab === id ? 'page' : undefined}>{t(label)} <small>{queue.tabs[id].length}</small></Link>
      ))}
    </nav>
  );
  const running = rules.filter(({ enabled }) => enabled).length;
  const controls = rules.length > 0 && (
    <section className={'automation-switch ' + (running ? 'is-on' : 'is-off')}>
      <p>
        <strong>{running ? t('Automations are running: {running} of {count} feeds active.', { running, count: rules.length }) : t('Automations are stopped.')}</strong>{' '}
        {running ? t('Feeds are checked every 15 minutes and new items use AI credits.') : t('No feeds are checked and no AI credits are used.')}
        {queue.tabs.queued.length > 0 && ` ${queue.tabs.queued.length === 1
          ? running ? t('1 queued item will be written next.') : t('1 queued item will wait until you resume.')
          : running ? t('{count} queued items will be written next.', { count: queue.tabs.queued.length })
            : t('{count} queued items will wait until you resume.', { count: queue.tabs.queued.length })}`}
      </p>
      {canManageTeam(membership.role) && <div className="row-actions">
        {running > 0 && <form action={stopAllFeedsAction}>
          <input type="hidden" name="workspace" value={workspace} />
          <button type="submit" className="btn btn-danger">{t('⏹ Stop all automations')}</button>
        </form>}
        {running < rules.length && <form action={resumeAllFeedsAction}>
          <input type="hidden" name="workspace" value={workspace} />
          <button type="submit" className="btn">▶ {running ? t('Resume paused feeds') : t('Resume automations')}</button>
        </form>}
      </div>}
    </section>
  );
  if (tab) {
    const items = queue.tabs[tab];
    const [mediaJobs, types] = await Promise.all([
      postMediaJobs(user.id, workspace), mediaTypes(items.flatMap((item) => item.post?.revisions[0]?.mediaIds ?? [])),
    ]);
    const when = new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: membership.workspace.timeZone });
    const canApprove = canApprovePosts(membership.role);
    return (
      <>
        <h1>{t('Automations')}</h1>
        {nav}
        {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}{reason && status !== 'saved' ? ` ${t(reason)}` : ''}</p>}
        {controls}
        <p className="muted-line">{t(tabHelp[tab])}{tab === 'skipped' && queue.olderSkipped > 0 && ` ${t('{olderSkipped} older articles were also passed over without AI (only the newest ones per check are used).', { olderSkipped: queue.olderSkipped })}`}</p>
        {(tab === 'queued' || tab === 'writing') && items.length > 0 && <p><Link className="btn" href={`?tab=${tab}`}>{t('Refresh')}</Link></p>}
        {items.length ? <ul className="post-list">{items.map((item) => {
          const revision = item.post?.revisions[0];
          return (
            <li key={item.ruleId + item.sourceKey}>
              <article id={item.post ? `post-${item.post.id}` : undefined}>
                <h2 className="post-head">
                  <span className={'badge ' + (({ awaiting: 'badge-warn', approved: 'badge-ok', failed: 'badge-bad' } as Record<string, string>)[tab] ?? 'badge-muted')}>{t(aiQueueTabs.find(({ id }) => id === tab)?.label ?? '')}</span>
                  <small>{item.rule.name} · {when.format(item.importedAt)}</small>
                </h2>
                <p><strong>{item.title ?? t('Feed article')}</strong></p>
                {item.aiNote && <p className="muted-line">{item.aiNote}</p>}
                {revision && <p className="post-content">{revision.content}</p>}
                {revision && revision.mediaIds.length > 0 && (<div className="media-strip small">
                    {revision.mediaIds.slice(0, 4).map((id) => <MediaThumb key={id} className="queue-thumb" src={`/app/${workspace}/media/${id}`} type={types.get(id)} />)}
                  </div>)}
                {tab === 'awaiting' && canApprove && item.post?.state === 'IN_REVIEW' && (<ApprovePanel workspace={workspace} postId={item.post.id} revision={item.post.revision} channels={channels}
                    checked={item.post.revisions[0]?.channelIds ?? []} back="automations" earliest={dateToWorkspaceTime(new Date(Date.now() + 60_000), membership.workspace.timeZone)}
                    timeZone={membership.workspace.timeZone} />)}
                {item.post && <PostMediaButtons workspace={workspace} postId={item.post.id} state={item.post.state} jobs={mediaJobs.get(item.post.id) ?? []} back="automations" />}
                {item.post?.aiNote && (<details className="ai-note" open={tab === 'awaiting'}>
                    <summary>{t('✨ AI suggestions')}</summary>
                    <p style={{ whiteSpace: 'pre-line' }}>{item.post.aiNote}</p>
                  </details>)}
                {item.post && <div className="row-actions">
                  {tab === 'awaiting' && <Link className="btn" href={`/app/${workspace}/posts/${item.post.id}/edit`}>{t('Edit')}</Link>}
                  <Link className="btn" href={`/app/${workspace}/posts#post-${item.post.id}`}>{t('Open in Posts')}</Link>
                  {item.post.destinations.filter(({ permalink }) => permalink).map(({ permalink }) => (
                    <a key={permalink} className="btn" href={permalink!} target="_blank" rel="noreferrer">{t('View live post')}</a>
                  ))}
                </div>}
              </article>
            </li>
          );
        })}</ul> : <section className="panel"><p>{t('Nothing here right now.')}</p></section>}
      </>
    );
  }
  const canManage = canManageTeam(membership.role);
  const canRun = canWritePosts(membership.role);
  const textQuote = aiQuote('TEXT');
  const imageQuote = aiQuote('IMAGE');
  const perCheck = Number(process.env.RSS_AI_ITEMS_PER_CHECK ?? 3) || 3;
  const format = new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: membership.workspace.timeZone });
  return (
    <>
      <h1>{t('Automations')}</h1>
      {nav}
      {controls}
      {canManage && <Link href={`/app/${workspace}/automations/webhooks`}>{t('Manage outbound webhooks')}</Link>}
      <h2>{t('RSS publishing rules')}</h2>
      {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}</p>}
      {canManage && (rssConfigured() ? (<form action={addFeedAction} className="identity-form">
          <input type="hidden" name="workspace" value={workspace} />
          <label htmlFor="feed-topic">{t('Your topic of interest')}</label>
          <input id="feed-topic" name="aiTopic" maxLength={300} required placeholder={t('Digital marketing tips for small businesses in India')} />
          <p className="muted-line">
            {textQuote ? t('Google News and Bing News search for this topic, and the AI keeps only items about it when it writes your posts.') : t('Google News and Bing News search for this topic.')}
          </p>

          <fieldset className="feed-choices">
            <legend>{t('Where should posts come from? Pick one or more')}</legend>
            {feedPresets.map((preset) => (
              <label key={preset.id} className="channel-choice feed-choice">
                <input type="checkbox" name="preset" value={preset.id} defaultChecked={preset.id === 'google-news'} />
                <span><strong>{preset.name}</strong><small>{t(preset.note)}</small></span>
              </label>
            ))}
            <label className="channel-choice feed-choice">
              <input type="checkbox" name="useCustom" value="yes" />
              <span><strong>{t('My own feed link')}</strong><small>{t('Any blog, news site or YouTube channel feed.')}</small></span>
            </label>
            <label htmlFor="feed-url" className="sr-only">{t('Your feed link')}</label>
            <input id="feed-url" name="url" type="url" maxLength={2048} placeholder={t('https://example.com/feed')} />
            <p className="muted-line">
              {t('WordPress sites use {code}, Blogger uses {code2}, and a YouTube channel\'s feed is {code3}. Each source is checked every 15 minutes.', { code: <code>/feed</code>, code2: <code>/feeds/posts/default</code>, code3: <code>https://www.youtube.com/feeds/videos.xml?channel_id=CHANNEL_ID</code> })}
            </p>
          </fieldset>

          {textQuote && <fieldset>
            <legend>{t('AI writer')}</legend>
            <p className="muted-line">
              {t('Each new item is checked against your topic: off-topic items are skipped, and the rest are written as ready-to-review posts with suggestions (why it matters, when to post, other angles). Nothing is published until you approve it.')}
            </p>
            <label htmlFor="ai-instructions">{t('Brand, audience and tone (optional)')}</label>
            <textarea id="ai-instructions" name="aiInstructions" rows={3} maxLength={1500}
              placeholder={t('We are Xolnet Technologies: digital marketing, IT products and IT training. Friendly, practical tone; speak to business owners; end with a question.')} />
            {imageQuote && <label className="channel-choice">
              <input type="checkbox" name="aiImage" value="yes" /> {t('Also create a matching image for each post (+{credits} credits per post; needed for Instagram)', { credits: imageQuote.credits })}
            </label>}
            <p className="muted-line">
              {textQuote.credits === 1 ? t('Cost: 1 credit per item checked.') : t('Cost: {credits} credits per item checked.', { credits: textQuote.credits })}{' '}
                {imageQuote && `${t('Each image costs {credits} more credits.', { credits: imageQuote.credits })} `}{t('Up to {perCheck} new items per source per check.', { perCheck })} <Link className="web-purchase" href={`/app/${workspace}/billing`}>{t('Buy credits')}</Link>
            </p>
          </fieldset>}
          {channels.length > 0 && <fieldset>
            <legend>{t('Channels for the new posts')}</legend>
            {channels.map((channel) => <label key={channel.id} className="channel-choice">
              <input type="checkbox" name="channel" value={channel.id} /> {channel.name} ({channel.provider})
            </label>)}
            <label className="channel-choice">
              <input type="checkbox" name="publishAfterApproval" value="yes" /> {t('After I approve a post, schedule it automatically in the channels\' next free posting slot')}
            </label>
          </fieldset>}
          <button type="submit" className="primary">{t('Start these feeds')}</button>
        </form>) : <p>{t('Ask your operator to configure approved RSS feeds.')}</p>)}
      {rules.some(({ runs }) => runs.some(({ state }) => state === 'QUEUED')) &&
        <Link href={`/app/${workspace}/automations?status=refresh`}>{t('Check run status')}</Link>}
      {rules.length ? <ul className="post-list">{rules.map((rule) => (
        <li key={rule.id}>
          <article>
            <h2>{rule.name}</h2>
            <p>{rule.sourceUrl}</p>
            <p>{rule.enabled ? t('Enabled · every 15 minutes') : t('Paused')}</p>
            {rule.aiTopic && <p><strong>{t('AI writer:')}</strong> {rule.aiImage
              ? t('keeps items about “{aiTopic}”, with an image. New posts wait in <a>Posts → In review</a>.', { aiTopic: rule.aiTopic, a: (text) => <Link href={`/app/${workspace}/posts?state=IN_REVIEW`}>{text}</Link> })
              : t('keeps items about “{aiTopic}”. New posts wait in <a>Posts → In review</a>.', { aiTopic: rule.aiTopic, a: (text) => <Link href={`/app/${workspace}/posts?state=IN_REVIEW`}>{text}</Link> })}</p>}
            <p>{rule.publishAfterApproval ? t('Approved posts are scheduled automatically in the next free slot') : rule.aiTopic ? t('You approve each post, then post or schedule it') : t('Import as drafts')}</p>
            {rule.channelIds.length > 0 && <p>{t('Channels: {list}', { list: channels.filter(({ id }) => rule.channelIds.includes(id)).map(({ name }) => name).join(', ') })}</p>}
            {rule.aiTopic && rule.imports.some(({ aiState }) => aiState) && <ul className="workspaces-list" aria-label={t('AI writer results')}>
              {rule.imports.filter(({ aiState }) => aiState).map((item) => (
                <li key={item.sourceKey}>
                  <span>{item.title ?? t('Feed item')}</span>
                  <span className={'badge ' + ({ DONE: 'badge-ok', SKIPPED: 'badge-muted', FAILED: 'badge-bad' }[item.aiState ?? ''] ?? 'badge-warn')}>
                    {{ DONE: t('Post written'), SKIPPED: t('Skipped'), FAILED: t('Failed'), PENDING: t('Writing…') }[item.aiState ?? ''] ?? item.aiState}
                  </span>
                  {item.aiState === 'DONE' && item.postId && <Link href={`/app/${workspace}/posts#post-${item.postId}`}>{t('Review post')}</Link>}
                  {item.aiNote && <p className="muted-line">{item.aiNote}</p>}
                </li>
              ))}
            </ul>}
            {!rule.aiTopic && rule.imports.length > 0 && <ul className="workspaces-list" aria-label={t('Feed publishing status')}>
              {rule.imports.map((item) => (
                <li key={item.sourceKey}>
                  <span>{item.post?.state === 'CANCELED' ? t('Canceled')
                    : item.post?.scheduledAt ? t('Scheduled for {scheduledAt}', { scheduledAt: format.format(item.post.scheduledAt) })
                    : item.scheduleState === 'BLOCKED' ? t('Scheduling blocked')
                    : item.post?.state === 'APPROVED' ? t('Awaiting a shared slot')
                    : item.post?.state === 'DRAFT' ? t('Draft needs review preparation') : t('Awaiting review')}</span>
                  {item.scheduleError && <p>{t(item.scheduleError)}</p>}
                </li>
              ))}
            </ul>}
            {canRun && rule.enabled && <form action={runFeedAction}>
              <input type="hidden" name="workspace" value={workspace} />
              <input type="hidden" name="id" value={rule.id} />
              <button type="submit">{t('Run now')}</button>
            </form>}
            {canManage && <form action={toggleFeedAction}>
              <input type="hidden" name="workspace" value={workspace} />
              <input type="hidden" name="id" value={rule.id} />
              <input type="hidden" name="enabled" value={rule.enabled ? 'no' : 'yes'} />
              <button type="submit">{rule.enabled ? t('Pause rule') : t('Enable rule')}</button>
            </form>}
            {rule.runs.length > 0 && <ul className="workspaces-list" aria-label={t('Recent runs')}>{rule.runs.map((run) => (
              <li key={run.id}>
                <time dateTime={run.createdAt.toISOString()}>{format.format(run.createdAt)}</time>
                <span>{t(run.state.toLowerCase())}{run.state === 'COMPLETED' ? ` · ${rule.aiTopic ? t('{count} new items for AI', { count: run.imported }) : t('{count} drafts', { count: run.imported })}` : ''}</span>
                {run.error && <p>{t(run.error)}</p>}
              </li>
            ))}</ul>}
          </article>
        </li>
      ))}</ul> : <p>{t('No RSS rules yet.')}</p>}
    </>
  );
}
