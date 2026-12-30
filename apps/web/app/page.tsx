import Link from 'next/link';
import { PublicFooter } from './public-footer';
import { StoreLinks } from './store-links';
import { msg } from '../lib/i18n';
import { getT } from '../lib/i18n-server';

const connect = '/app?intent=channels';

const providers = [
  ['facebook', 'f', 'Facebook'], ['instagram', 'ig', 'Instagram'], ['linkedin', 'in', 'LinkedIn'], ['youtube', '▶', 'YouTube'],
  ['x', 'X', 'X'], ['telegram', 'tg', 'Telegram'], ['discord', 'dc', 'Discord'],
] as const;

const week = [
  [msg('Mon 16'), [['9:00', msg('Campaign teaser'), 'ok'], ['14:30', msg('Behind the scenes'), '']]],
  [msg('Tue 17'), [['11:00', msg('Customer story'), 'warn']]],
  [msg('Wed 18'), [['10:15', msg('Product launch thread'), ''], ['18:00', msg('Launch recap'), '']]],
  [msg('Thu 19'), [['12:00', msg('Team spotlight'), 'ok']]],
  [msg('Fri 20'), [['16:45', msg('Weekend giveaway'), '']]],
] as const;

const icon = (path: string) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
);

export default async function Home() {
  const t = await getT();
  return (
    <div className="landing">
      <div className="landing-glow" aria-hidden="true" />
      <main className="public-home">
        <nav className="public-nav" aria-label={t('Main navigation')}>
          <Link href="/" className="wordmark">Superstar</Link>
          <div>
            <a className="hide-sm" href="#features">{t('Features')}</a>
            <a className="hide-sm" href="#channels">{t('Channels')}</a>
            <Link className="hide-sm" href="/guide">{t('Guide')}</Link>
            <Link href="/pricing">{t('View plans')}</Link>
            <Link href="/login" className="btn btn-outline btn-pill">{t('Sign in')}</Link>
          </div>
        </nav>

        <section className="landing-hero">
          <a className="eyebrow" href="#new"><b>{t('New')}</b> {t('Client connect links, Reels and Stories')}</a>
          <h1>{t('Plan, approve and publish <span>every social post</span> from one calendar', { span: (text) => <span className="gradient-text">{text}</span> })}</h1>
          <p>{t('Superstar brings your channels, your team and your clients into one workspace. Draft with AI, collect approvals, then schedule to every network at once.')}</p>
          <div className="landing-actions">
            <Link href={connect} className="btn btn-light btn-pill">{t('Connect your channels →')}</Link>
            <Link href="/guide" className="btn btn-outline btn-pill">{t('See how it works')}</Link>
          </div>
          <StoreLinks />
          <ul className="provider-strip" aria-label={t('Supported networks')} id="channels">
            {providers.map(([id, mark, name]) => <li key={id} data-provider={id} title={name}><span aria-hidden="true">{mark}</span><span className="sr-only">{name}</span></li>)}
          </ul>
        </section>

        <figure className="app-preview" aria-label={t('Superstar calendar preview')}>
          <div className="app-preview-window">
            <div className="app-preview-side" aria-hidden="true">
              <span className="wordmark">Superstar</span>
              <span>{t('Overview')}</span><span className="on">{t('Calendar')}</span><span>{t('Posts')}</span><span>{t('Channels')}</span><span>{t('Analytics')}</span><span>{t('AI Studio')}</span>
            </div>
            <div className="app-preview-main">
              <div className="app-preview-top"><span>{t('Nov 16 – 20, 2026')}</span><i>{t('+ Create post')}</i></div>
              <ol className="app-preview-grid" aria-label={t('Sample campaign agenda')}>
                {week.map(([day, items]) => (
                  <li key={day}>
                    <h4>{t(day)}</h4>
                    {items.map(([time, title, tone]) => <p key={title} className={tone}><b>{time}</b><br />{t(title)}</p>)}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </figure>

        <section className="landing-section" aria-labelledby="audience-title">
          <h2 id="audience-title">{t('Built for the people behind the posts')}</h2>
          <p className="section-lead">{t('Whether you run one brand or forty, Superstar keeps the plan, the approvals and the results in one place.')}</p>
          <div className="audience-grid">
            <article>
              <div className="icon-bubble">{icon('M12 3l2.5 5.5L20 9.5l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-1z')}</div>
              <h3>{t('Creators')}</h3>
              <p>{t('Batch a week of content in an afternoon and let the calendar post it at the right time.')}</p>
            </article>
            <article>
              <div className="icon-bubble">{icon('M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM20 19v-1.5a3.5 3.5 0 0 0-2.5-3.3M15.5 3.7a3.5 3.5 0 0 1 0 6.6')}</div>
              <h3>{t('Marketing teams')}</h3>
              <p>{t('Draft together, review with roles and permissions, and keep one shared view of what ships when.')}</p>
            </article>
            <article>
              <div className="icon-bubble">{icon('M3 21h18M5 21V8l7-5 7 5v13M9 21v-6h6v6')}</div>
              <h3>{t('Agencies')}</h3>
              <p>{t('Group channels by client, send review links for sign-off, and report on every account.')}</p>
            </article>
          </div>
        </section>

        <section className="landing-section" id="features" aria-labelledby="features-title">
          <h2 id="features-title">{t('From first draft to published post')}</h2>
          <p className="section-lead">{t('Everything you need to run social, without juggling five tools.')}</p>
          <div className="feature-grid">
            <article className="feature-card tone-a">
              <small>{t('Plan')}</small>
              <h3>{t('A calendar your whole team can read at a glance')}</h3>
              <p>{t('Week and month views, client groups and shared posting slots keep every channel on schedule.')}</p>
            </article>
            <article className="feature-card tone-b">
              <small>{t('Create')}</small>
              <h3>{t('AI Studio for copy and visuals')}</h3>
              <p>{t('Generate captions, rewrite for each network and create images without leaving your workspace.')}</p>
            </article>
            <article className="feature-card">
              <small>{t('Review')}</small>
              <h3>{t('Client approval on the exact revision')}</h3>
              <ul><li>{t('Shareable review links')}</li><li>{t('Comments on every draft')}</li><li>{t('Approvals tracked per revision')}</li></ul>
            </article>
            <article className="feature-card">
              <small>{t('Publish and automate')}</small>
              <h3>{t('Schedule everywhere, then connect your stack')}</h3>
              <ul><li>{t('Per-channel delivery status')}</li><li>{t('REST API, SDK, CLI and MCP (YouTube not included)')}</li><li>{t('Webhooks and RSS automations')}</li></ul>
              <p>{t('YouTube works only inside Superstar. Our API, SDK, CLI, MCP server and webhooks, and any outside AI agent using them, cannot read YouTube data or act on YouTube. A person approves every YouTube post, and replies are sent only by your team.')}</p>
            </article>
          </div>
        </section>

        <section className="landing-section" id="new" aria-labelledby="new-title">
          <h2 id="new-title">{t('New for agencies and creators')}</h2>
          <p className="section-lead">{t('The jobs that used to need a phone call, a shared password or a second app.')}</p>
          <div className="feature-grid">
            <article className="feature-card tone-a">
              <small>{t('Client connect links')}</small>
              <h3>{t('Clients connect their own accounts')}</h3>
              <p>{t('Send a link. Your client signs in on Facebook, Instagram, LinkedIn, YouTube or X themselves, with no password sharing and no Superstar account, and the channel appears in your workspace.')}</p>
            </article>
            <article className="feature-card tone-b">
              <small>{t('Reels and Stories')}</small>
              <h3>{t('Post as a Reel or Story')}</h3>
              <p>{t('Publish videos as Facebook and Instagram Reels, post Stories, and mix photos and videos in one Instagram carousel.')}</p>
            </article>
            <article className="feature-card">
              <small>{t('Reminders')}</small>
              <h3>{t('Facebook profiles and Groups too')}</h3>
              <p>{t('Networks don\'t let apps post to personal profiles or Groups. Superstar emails the post with its media when it\'s due, so posting by hand takes a minute, and tracks it as done.')}</p>
            </article>
          </div>
        </section>

        <section className="cta-band" aria-labelledby="cta-title">
          <h2 id="cta-title">{t('Your next month of content starts here')}</h2>
          <p>{t('Create a workspace, connect a channel and schedule your first post in minutes.')}</p>
          <div className="landing-actions">
            <Link href={connect} className="btn btn-light btn-pill">{t('Get started free')}</Link>
            <Link href="/pricing" className="btn btn-outline btn-pill">{t('Compare plans')}</Link>
          </div>
        </section>

        <PublicFooter />
      </main>
    </div>
  );
}
