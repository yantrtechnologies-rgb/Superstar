import Link from 'next/link';
import { company } from './company';
import { StoreLinks } from './store-links';

/** Footer for every public page: navigation, legal links and the operating company's registered details. */
export function PublicFooter() {
  return (
    <footer className="public-footer">
      <Link href="/" className="wordmark">Superstar</Link>
      <nav aria-label="Footer">
        <Link href="/guide">User guide</Link>
        <Link href="/pricing">Pricing</Link>
        <Link href="/contact">Contact</Link>
        <Link href="/legal/privacy">Privacy</Link>
        <Link href="/legal/terms">Terms</Link>
        <Link href="/legal/refunds">Refunds</Link>
        <Link href="/legal/data-deletion">Data deletion</Link>
      </nav>
      <StoreLinks />
      <p className="public-footer-company">
        Superstar is made by <a href={company.website}>Xolnet</a>, Sambalpur, Odisha.<br />
        © {new Date().getFullYear()} {company.legalName} · CIN {company.cin} · {company.address} ·{' '}
        <a href={`mailto:${company.email}`}>{company.email}</a>
      </p>
    </footer>
  );
}
