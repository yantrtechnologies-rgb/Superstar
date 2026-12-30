import Link from 'next/link';
import { company } from './company';
import { LanguagePicker } from './language-picker';
import { StoreLinks } from './store-links';
import { getT } from '../lib/i18n-server';

/** Footer for every public page: navigation, legal links and the operating company's registered details. */
export async function PublicFooter() {
  const t = await getT();
  return (
    <footer className="public-footer">
      <Link href="/" className="wordmark">Superstar</Link>
      <nav aria-label={t('Footer')}>
        <Link href="/guide">{t('User guide')}</Link>
        <Link href="/pricing">{t('Pricing')}</Link>
        <Link href="/contact">{t('Contact')}</Link>
        <Link href="/legal/privacy">{t('Privacy')}</Link>
        <Link href="/legal/terms">{t('Terms')}</Link>
        <Link href="/legal/refunds">{t('Refunds')}</Link>
        <Link href="/legal/data-deletion">{t('Data deletion')}</Link>
      </nav>
      <StoreLinks />
      <LanguagePicker id="footer-language" />
      <p className="public-footer-company">
        {t('Superstar is made by {company}, Sambalpur, Odisha.', { company: <a href={company.website}>Xolnet</a> })}<br />
        © {new Date().getFullYear()} {company.legalName} · CIN {company.cin} · {company.address} ·{' '}
        <a href={`mailto:${company.email}`}>{company.email}</a>
      </p>
    </footer>
  );
}
