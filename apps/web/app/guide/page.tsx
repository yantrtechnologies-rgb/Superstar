import Link from 'next/link';
import { PublicFooter } from '../public-footer';
import { GuideNav } from './guide-nav';
import { guideTopics } from './topics';

export const metadata = {
  title: 'User guide',
  description: 'Step-by-step instructions with pictures for every part of Superstar: channels, posts, approvals, calendar, AI and more.',
};

export default function Guide() {
  return (
    <main className="legal-page guide-page">
      <GuideNav />
      <article>
        <h1>User guide</h1>
        <p>Pick a topic for step-by-step instructions with pictures. The numbers in the steps match the orange numbers on each picture. New here? Start with your first post.</p>
        <p><Link href="/guide/getting-started#first-post" className="btn btn-primary btn-pill">Make your first post</Link></p>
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
