import Link from 'next/link';
import { company } from '../company';
import { PublicFooter } from '../public-footer';

export const metadata = {
  title: 'Contact',
  description: 'Contact the team behind Superstar for support, billing, privacy or partnership questions.',
};

export default function Contact() {
  return (
    <main className="legal-page">
      <nav className="public-nav" aria-label="Main navigation">
        <Link href="/" className="wordmark">Superstar</Link>
        <div><Link href="/pricing">Pricing</Link><Link href="/login">Sign in</Link></div>
      </nav>
      <article>
        <p className="legal-kicker">We usually reply within one working day</p>
        <h1>Contact us</h1>
        <p>Superstar is built and operated by {company.legalName}, a company registered in India. Write to us about support, billing, privacy or data deletion, or partnerships.</p>

        <div className="contact-card">
          <p><strong>Email:</strong> <a href={`mailto:${company.email}`}>{company.email}</a></p>
          <p><strong>Company:</strong> {company.legalName}</p>
          <p><strong>Corporate Identification Number:</strong> {company.cin}</p>
          <p><strong>Registered address:</strong> {company.address}</p>
          <p><strong>Company website:</strong> <a href={company.website}>{company.website.replace(/^https:\/\/|\/$/g, '')}</a></p>
        </div>

        <h2>Common requests</h2>
        <ul>
          <li><strong>Support:</strong> include your workspace name and, for a post that didn&apos;t publish, the error shown on the post.</li>
          <li><strong>Billing and refunds:</strong> see the <Link href="/legal/refunds">refund and cancellation policy</Link> and include the Razorpay payment ID.</li>
          <li><strong>Deleting your data:</strong> follow the <Link href="/legal/data-deletion">data deletion instructions</Link>.</li>
        </ul>
      </article>
      <PublicFooter />
    </main>
  );
}
