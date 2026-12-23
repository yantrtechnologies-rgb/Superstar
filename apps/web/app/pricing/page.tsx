import { formatMoney, GST_RATE, planCatalog, planFeatures, planIds, planPrice, withGst } from '@cadencedesk/data';
import Link from 'next/link';
import { dollarBilling } from '../../lib/razorpay-billing';
import { CurrencyButton } from '../currency-button';
import { PublicFooter } from '../public-footer';

export const metadata = {
  title: 'Pricing',
  description: 'Superstar plans: start free with one channel, or schedule to up to 10 channels with your team and clients.',
};

// Whether dollar plans are set up is a server setting, so the page is made per request.
export const dynamic = 'force-dynamic';

const gstPercent = Math.round(GST_RATE * 100);

const faqs: [string, string][] = [
  ['Is GST included?', `No. Prices are shown before GST, and ${gstPercent}% GST is added at checkout. For example, Creator is ${formatMoney(planPrice('creator', 'INR'), 'INR')} + GST = ${formatMoney(withGst(planPrice('creator', 'INR')), 'INR')} a month.`],
  ['How do I pay?', 'Plans are billed monthly through Razorpay with a card or a bank e-mandate, and renew automatically each month. AI credit packs are one-time payments and also accept net banking.'],
  ['Can I change or cancel my plan?', 'Yes. Cancel any time from the Billing page and you keep your plan until the end of the month you paid for. To change plans, cancel and subscribe to the new plan, or contact us and we will switch it for you. See the refund and cancellation policy for details.'],
  ['What counts as a channel?', 'Each connected account is one channel: a Facebook Page, an Instagram account, a LinkedIn profile or page, a YouTube channel, an X account, a Telegram channel, a Discord channel or a reminder channel for a Facebook profile or Group.'],
  ['What happens if I go over my plan?', 'You cannot connect more channels or invite more people than your plan allows. If you move to a smaller plan while you have more channels connected, scheduling is paused until you disconnect the extra channels or upgrade. Nothing is deleted.'],
  ['Do I need my own developer accounts?', 'No. You sign in to each network with your own account and Superstar handles the rest.'],
];

const dollarFaqs: [string, string][] = [
  ['Is tax included?', 'Dollar prices are for customers outside India and Superstar adds no GST to them. Your bank may add its own fees or local taxes.'],
  ['How do I pay?', 'Plans are billed monthly in US dollars through Razorpay by card, and renew automatically each month. AI credit packs are one-time card payments.'],
];

export default function PricingPage() {
  const dollars = dollarBilling();
  // With dollar plans set up, both prices are on the page and CSS shows the visitor's own (see .in-usd in globals.css).
  const rupeeClass = dollars ? ' in-inr' : '';
  return (
    <main className="public-home pricing-page">
      <nav className="public-nav" aria-label="Main navigation">
        <Link className="wordmark" href="/">Superstar</Link>
        <Link href="/login" className="primary">Sign in</Link>
      </nav>
      <header className="pricing-hero">
        <h1>Simple plans for every team</h1>
        <p>Schedule posts to Facebook, Instagram, LinkedIn, YouTube, X, Telegram and Discord from one calendar. Start free, upgrade when you need more channels.</p>
        {dollars && (
          <>
            <p className="in-inr">Prices in Indian rupees. Outside India? <CurrencyButton to="USD">Show US dollars</CurrencyButton></p>
            <p className="in-usd">Prices in US dollars, for customers outside India. In India? <CurrencyButton to="INR">Show rupees</CurrencyButton></p>
          </>
        )}
      </header>
      <div className="pricing-grid">
        {planIds.map((id) => {
          const plan = planCatalog[id];
          return (
            <section key={id} className={'pricing-card' + (id === 'team' ? ' featured' : '')} aria-labelledby={`plan-${id}`}>
              {id === 'team' && <span className="pricing-badge">Most popular</span>}
              <h2 id={`plan-${id}`}>{plan.name}</h2>
              <p className="pricing-tagline">{plan.tagline}</p>
              <p className={'pricing-price' + rupeeClass}>
                <strong>{formatMoney(plan.monthlyInr, 'INR')}</strong>
                <span>{plan.monthlyInr ? ' / month + GST' : ' forever'}</span>
              </p>
              <p className={'pricing-gst' + rupeeClass}>{plan.monthlyInr ? `${formatMoney(withGst(plan.monthlyInr), 'INR')} a month including ${gstPercent}% GST` : 'No card needed'}</p>
              {dollars && (
                <>
                  <p className="pricing-price in-usd">
                    <strong>{formatMoney(plan.monthlyUsd, 'USD')}</strong>
                    <span>{plan.monthlyUsd ? ' / month' : ' forever'}</span>
                  </p>
                  <p className="pricing-gst in-usd">{plan.monthlyUsd ? 'No GST added' : 'No card needed'}</p>
                </>
              )}
              <ul className="pricing-limits">
                <li><strong>{plan.channels}</strong> {plan.channels === 1 ? 'channel' : 'channels'}</li>
                <li><strong>{plan.seats}</strong> {plan.seats === 1 ? 'user' : 'team members'}</li>
              </ul>
              <ul className="pricing-features">
                {planFeatures[id].map((feature) => <li key={feature}>{feature}</li>)}
              </ul>
              <Link href={id === 'free' ? '/signup' : `/pricing/choose?plan=${id}`} prefetch={false} className={'pricing-cta' + (id === 'team' ? ' primary' : '') + (id === 'free' ? '' : ' web-purchase')}>
                {id === 'free' ? 'Start free' : `Choose ${plan.name}`}
              </Link>
            </section>
          );
        })}
      </div>
      <section className="pricing-faq">
        <h2>Frequently asked questions</h2>
        {dollars && dollarFaqs.map(([q, a]) => (
          <details key={'usd ' + q} className="in-usd">
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
        {faqs.map(([q, a], index) => (
          // The first two answers are about rupee payments; dollar visitors see their own versions above.
          <details key={q} className={index < 2 ? rupeeClass.trim() : undefined}>
            <summary>{q}</summary>
            <p>{a}</p>
          </details>
        ))}
      </section>
      <PublicFooter />
    </main>
  );
}
