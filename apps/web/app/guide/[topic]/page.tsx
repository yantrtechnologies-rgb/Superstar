import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EnglishOnly } from '../../english-only';
import { PublicFooter } from '../../public-footer';
import { GuideNav } from '../guide-nav';
import images from '../images.json';
import { Rich } from '../rich';
import { Shot } from '../shot';
import { findTopic, guideTopics, type GuideSection } from '../topics';
import { getT } from '../../../lib/i18n-server';

export const dynamicParams = false;
export const generateStaticParams = () => guideTopics.map(({ slug }) => ({ topic: slug }));

type Props = { params: Promise<{ topic: string }> };

export async function generateMetadata({ params }: Props) {
  const topic = findTopic((await params).topic);
  return topic ? { title: `${topic.title} · User guide`, description: topic.summary } : {};
}

async function Section({ section }: { section: GuideSection }) {
  const t = await getT();
  const size = section.image ? (images as Record<string, number[]>)[section.image] : undefined;
  return (
    <section id={section.id} aria-labelledby={`${section.id}-title`} className={section.purchase ? 'web-purchase' : undefined}>
      <h2 id={`${section.id}-title`}>{section.title}</h2>
      {section.where && <p className="guide-where">{t('Where: {where}', { where: section.where })}</p>}
      {section.intro && <p><Rich text={section.intro} /></p>}
      {section.image && size && (<Shot src={`/guide/${section.image}.webp`} alt={section.alt ?? section.title} width={size[0]!} height={size[1]!} />)}
      {section.steps && <ol className="guide-steps">{section.steps.map((step) => <li key={step}><Rich text={step} /></li>)}</ol>}
      {section.table && (<div className="guide-table" role="region" aria-label={section.title} tabIndex={0}>
          <table>
            <thead><tr>{section.table.head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
            <tbody>
              {section.table.rows.map(([first, ...rest]) => (
                <tr key={first}><th scope="row">{first}</th>{rest.map((cell, index) => <td key={index}>{cell}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>)}
      {section.points && <ul>{section.points.map((point) => <li key={point}><Rich text={point} /></li>)}</ul>}
      {section.note && <p className="guide-note"><Rich text={section.note} /></p>}
    </section>
  );
}

export default async function GuideTopicPage({ params }: Props) {
  const t = await getT();
  const { topic: slug } = await params;
  const topic = findTopic(slug);
  if (!topic) notFound();
  const index = guideTopics.indexOf(topic);
  const previous = guideTopics[index - 1];
  const next = guideTopics[index + 1];
  return (
    <main className="legal-page guide-page">
      <GuideNav />
      <article dir="ltr">
        <EnglishOnly />
        <h1>{topic.title}</h1>
        <p>{topic.summary}</p>
        {topic.purchase && <p className="app-only">{t('Plans and credits can\'t be bought or changed in the app.')}</p>}
        {topic.sections.length > 1 && (<nav className="guide-contents" aria-label={t('On this page')}>
            <ul>{topic.sections.map(({ id, title }) => <li key={id}><a href={`#${id}`}>{title}</a></li>)}</ul>
          </nav>)}
        {topic.sections.map((section) => <Section key={section.id} section={section} />)}
        <nav className="guide-pager" aria-label={t('More topics')}>
          {previous && <Link href={`/guide/${previous.slug}`} className={previous.purchase ? 'web-purchase' : undefined}>← {previous.title}</Link>}
          {next && <Link href={`/guide/${next.slug}`} className={'guide-next' + (next.purchase ? ' web-purchase' : '')}>{next.title} →</Link>}
        </nav>
      </article>
      <PublicFooter />
    </main>
  );
}
