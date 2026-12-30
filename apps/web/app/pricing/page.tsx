import { formatMoney, GST_RATE, planCatalog, planFeatures, planIds, planPrice, withGst } from '@cadencedesk/data';
import Link from 'next/link';
import { dollarBilling } from '../../lib/razorpay-billing';
import { CurrencyButton } from '../currency-button';
import { PublicFooter } from '../public-footer';
import { msg } from '../../lib/i18n';
import { getT } from '../../lib/i18n-server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Pricing'), description: t('Superstar plans: start free with one channel, or schedule to up to 10 channels with your team and clients.') };
}

// Whether dollar plans are set up is a server setting, so the page is made per request.
export const dynamic = 'force-dynamic';

const gstPercent = Math.round(GST_RATE * 100);

/** Filled into the answers below. */
const faqValues = { gstPercent, net: formatMoney(planPrice('creator', 'INR'), 'INR'), gross: formatMoney(withGst(planPrice('creator', 'INR')), 'INR') };

const faqs: [string, string][] = [
  [msg('Is GST included?'), msg('No. Prices are shown before GST, and {gstPercent}% GST is added at checkout. For example, Creator is {net} + GST = {gross} a month.')],
  [msg('How do I pay?'), msg('Plans are billed monthly through Razorpay with a card or a bank e-mandate, and renew automatically each month. AI credit packs are one-time payments and also accept net banking.')],
  [msg('Can I change or cancel my plan?'), msg('Yes. Cancel any time from the Billing page and you keep your plan until the end of the month you paid for. To change plans, cancel and subscribe to the new plan, or contact us and we will switch it for you. See the refund and cancellation policy for details.')],
  [msg('What counts as a channel?'), msg('Each connected account is one channel: a Facebook Page, an Instagram account, a LinkedIn profile or page, a YouTube channel, an X account, a Telegram channel, a Discord channel or a reminder channel for a Facebook profile or Group.')],
  [msg('What happens if I go over my plan?'), msg('You cannot connect more channels or invite more people than your plan allows. If you move to a smaller plan while you have more channels connected, scheduling is paused until you disconnect the extra channels or upgrade. Nothing is deleted.')],
  [msg('Do I need my own developer accounts?'), msg('No. You sign in to each network with your own account and Superstar handles the rest.')],
];

const dollarFaqs: [string, string][] = [
  [msg('Is tax included?'), msg('Dollar prices are for customers outside India and Superstar adds no GST to them. Your bank may add its own fees or local taxes.')],
  [msg('How do I pay?'), msg('Plans are billed monthly in US dollars through Razorpay by card, and renew automatically each month. AI credit packs are one-time card payments.')],
];

export default async function PricingPage() {
  const t = await getT();
  const dollars = dollarBilling();
  // With dollar plans set up, both prices are on the page and CSS shows the visitor's own (see .in-usd in globals.css).
  const rupeeClass = dollars ? ' in-inr' : '';
  return (
    <main className="public-home pricing-page">
      <nav className="public-nav" aria-label={t('Main navigation')}>
        <Link className="wordmark" href="/">Superstar</Link>
        <Link href="/login" className="primary">{t('Sign in')}</Link>
      </nav>
      <header className="pricing-hero">
        <h1>{t('Simple plans for every team')}</h1>
        <p>{t('Schedule posts to Facebook, Instagram, LinkedIn, YouTube, X, Telegram and Discord from one calendar. Start free, upgrade when you need more channels.')}</p>
        {dollars && (<>
            <p className="in-inr">{t('Prices in Indian rupees. Outside India?')} <CurrencyButton to="USD">{t('Show US dollars')}</CurrencyButton></p>
            <p className="in-usd">{t('Prices in US dollars, for customers outside India. In India?')} <CurrencyButton to="INR">{t('Show rupees')}</CurrencyButton></p>
          </>)}
      </header>
      <div className="pricing-grid">
        {planIds.map((id) => {
          const plan = planCatalog[id];
          return (
            <section key={id} className={'pricing-card' + (id === 'team' ? ' featured' : '')} aria-labelledby={`plan-${id}`}>
              {id === 'team' && <span className="pricing-badge">{t('Most popular')}</span>}
              <h2 id={`plan-${id}`}>{plan.name}</h2>
              <p className="pricing-tagline">{t(plan.tagline)}</p>
              <p className={'pricing-price' + rupeeClass}>
                <strong>{formatMoney(plan.monthlyInr, 'INR')}</strong>
                <span>{plan.monthlyInr ? ` ${t('/ month + GST')}` : ` ${t('forever')}`}</span>
              </p>
              <p className={'pricing-gst' + rupeeClass}>{plan.monthlyInr ? t('{price} a month including {gstPercent}% GST', { price: formatMoney(withGst(plan.monthlyInr), 'INR'), gstPercent }) : t('No card needed')}</p>
              {dollars && (<>
                  <p className="pricing-price in-usd">
                    <strong>{formatMoney(plan.monthlyUsd, 'USD')}</strong>
                    <span>{plan.monthlyUsd ? ` ${t('/ month')}` : ` ${t('forever')}`}</span>
                  </p>
                  <p className="pricing-gst in-usd">{plan.monthlyUsd ? t('No GST added') : t('No card needed')}</p>
                </>)}
              <ul className="pricing-limits">
                <li><strong>{plan.channels}</strong> {plan.channels === 1 ? t('channel') : t('channels')}</li>
                <li><strong>{plan.seats}</strong> {plan.seats === 1 ? t('user') : t('team members')}</li>
              </ul>
              <ul className="pricing-features">
                {planFeatures[id].map((feature) => <li key={feature}>{t(feature)}</li>)}
              </ul>
              <Link href={id === 'free' ? '/signup' : `/pricing/choose?plan=${id}`} prefetch={false} className={'pricing-cta' + (id === 'team' ? ' primary' : '') + (id === 'free' ? '' : ' web-purchase')}>
                {id === 'free' ? t('Start free') : t('Choose {name}', { name: plan.name })}
              </Link>
            </section>
          );
        })}
      </div>
      <section className="pricing-faq">
        <h2>{t('Frequently asked questions')}</h2>
        {dollars && dollarFaqs.map(([q, a]) => (
          <details key={'usd ' + q} className="in-usd">
            <summary>{t(q)}</summary>
            <p>{t(a, faqValues)}</p>
          </details>
        ))}
        {faqs.map(([q, a], index) => (
          // The first two answers are about rupee payments; dollar visitors see their own versions above.
          <details key={q} className={index < 2 ? rupeeClass.trim() : undefined}>
            <summary>{t(q)}</summary>
            <p>{t(a, faqValues)}</p>
          </details>
        ))}
      </section>
      <PublicFooter />
    </main>
  );
}
