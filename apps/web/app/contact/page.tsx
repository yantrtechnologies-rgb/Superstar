import Link from 'next/link';
import { company } from '../company';
import { PublicFooter } from '../public-footer';
import { getT } from '../../lib/i18n-server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Contact'), description: t('Contact the team behind Superstar for support, billing, privacy or partnership questions.') };
}

export default async function Contact() {
  const t = await getT();
  return (
    <main className="legal-page">
      <nav className="public-nav" aria-label={t('Main navigation')}>
        <Link href="/" className="wordmark">Superstar</Link>
        <div><Link href="/pricing">{t('Pricing')}</Link><Link href="/login">{t('Sign in')}</Link></div>
      </nav>
      <article>
        <p className="legal-kicker">{t('We usually reply within one working day')}</p>
        <h1>{t('Contact us')}</h1>
        <p>{t('Superstar is built and operated by {legalName}, a company registered in India. Write to us about support, billing, privacy or data deletion, or partnerships.', { legalName: company.legalName })}</p>

        <div className="contact-card">
          <p><strong>{t('Email:')}</strong> <a href={`mailto:${company.email}`}>{company.email}</a></p>
          <p><strong>{t('Company:')}</strong> {company.legalName}</p>
          <p><strong>{t('Corporate Identification Number:')}</strong> {company.cin}</p>
          <p><strong>{t('Registered address:')}</strong> {company.address}</p>
          <p><strong>{t('Company website:')}</strong> <a href={company.website}>{company.website.replace(/^https:\/\/|\/$/g, '')}</a></p>
        </div>

        <h2>{t('Common requests')}</h2>
        <ul>
          <li><strong>{t('Support:')}</strong> {t('include your workspace name and, for a post that didn\'t publish, the error shown on the post.')}</li>
          <li><strong>{t('Billing and refunds:')}</strong> {t('see the <a>refund and cancellation policy</a> and include the Razorpay payment ID.', { a: (text) => <Link href="/legal/refunds">{text}</Link> })}</li>
          <li><strong>{t('Deleting your data:')}</strong> {t('follow the <a>data deletion instructions</a>.', { a: (text) => <Link href="/legal/data-deletion">{text}</Link> })}</li>
        </ul>
      </article>
      <PublicFooter />
    </main>
  );
}
