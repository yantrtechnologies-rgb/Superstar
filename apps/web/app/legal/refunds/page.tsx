import Link from 'next/link';
import { company } from '../../company';
import { EnglishOnly } from '../../english-only';
import { PublicFooter } from '../../public-footer';

export const metadata = {
  title: 'Refund and Cancellation Policy',
  description: 'How to cancel a Superstar subscription and when payments are refunded.',
};

export default function Refunds() {
  return (
    <main className="legal-page">
      <nav className="public-nav" aria-label="Legal navigation">
        <Link href="/" className="wordmark">Superstar</Link>
        <div><Link href="/legal/privacy">Privacy</Link><Link href="/legal/terms">Terms</Link></div>
      </nav>
      <article dir="ltr">
        <EnglishOnly />
        <p className="legal-kicker">Effective 23 December 2026</p>
        <h1>Refund and Cancellation Policy</h1>
        <p>Superstar is operated by {company.legalName}. Paid plans are billed monthly through Razorpay: in Indian rupees with GST added at checkout for customers in India, or in US dollars where offered to customers outside India.</p>

        <h2>Cancelling a subscription</h2>
        <p>You can cancel at any time from the <strong>Usage and billing</strong> page in your workspace, or by emailing us. Cancellation stops the next renewal. Your plan stays active until the end of the month you have already paid for, and the workspace then moves to the Free plan. Your posts, media and channels are not deleted when you cancel.</p>

        <h2>Refunds</h2>
        <ul>
          <li><strong>Subscriptions:</strong> a monthly payment covers that month&apos;s service and is not refunded for partly used months after cancellation.</li>
          <li><strong>Duplicate or wrong charges:</strong> if you were charged twice, charged after cancelling, or charged an amount different from the price shown, we refund the extra amount in full.</li>
          <li><strong>Service not delivered:</strong> if a paid feature was unavailable for most of a billing month because of a fault on our side, contact us and we will refund or credit that month.</li>
          <li><strong>AI credit packs:</strong> credits are a one-time purchase and are not refundable once bought. Credits for an AI image or video that fails to generate are returned to your credit balance automatically.</li>
        </ul>

        <h2>How to request a refund</h2>
        <p>Email <a href={`mailto:${company.email}?subject=Superstar%20refund%20request`}>{company.email}</a> within 30 days of the charge, from your account email, with the workspace name and the Razorpay payment ID. We reply within 3 working days. Approved refunds are sent to the original payment method through Razorpay and usually reach your account within 5–7 working days, depending on your bank.</p>

        <h2>Plan changes</h2>
        <p>To move to a different plan, cancel and subscribe to the new plan, or contact us and we will switch it for you. Prices are listed on the <Link href="/pricing">pricing page</Link>.</p>
      </article>
      <PublicFooter />
    </main>
  );
}
