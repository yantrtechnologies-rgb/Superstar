import Link from 'next/link';
import { EnglishOnly } from '../english-only';
import { PublicFooter } from '../public-footer';
import { GuideNav } from './guide-nav';
import { guideTopics } from './topics';
import { getT } from '../../lib/i18n-server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('User guide'), description: t('Step-by-step instructions with pictures for every part of Superstar: channels, posts, approvals, calendar, AI and more.') };
}

export default async function Guide() {
  const t = await getT();
  return (
    <main className="legal-page guide-page">
      <GuideNav />
      <article dir="ltr">
        <EnglishOnly />
        <h1>{t('User guide')}</h1>
        <p>{t('Pick a topic for step-by-step instructions with pictures. The numbers in the steps match the orange numbers on each picture. New here? Start with your first post.')}</p>
        <p><Link href="/guide/getting-started#first-post" className="btn btn-primary btn-pill">{t('Make your first post')}</Link></p>
        <ul className="guide-topics">
          {guideTopics.map((topic) => (
            <li key={topic.slug} className={topic.purchase ? 'web-purchase' : undefined}>
              <h2><Link href={`/guide/${topic.slug}`}><span aria-hidden="true">{topic.icon}</span> {topic.title}</Link></h2>
              <p>{topic.summary}</p>
            </li>
          ))}
        </ul>
      </article>
      <PublicFooter />
    </main>
  );
}
