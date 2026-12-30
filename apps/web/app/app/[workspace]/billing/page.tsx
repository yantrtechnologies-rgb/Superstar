import {
  aiQuote, billingEnforced, creditPackIds, creditPackPrice, creditPacks, formatMoney, GST_RATE, planCatalog, planIds, planPrice, prisma, withTax,
  workspacePlan, type Currency, type PlanId,
} from '@cadencedesk/data';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currencyCookie, parseCurrency } from '../../../../lib/currency';
import { getMembership, requireUser } from '../../../../lib/require-user';
import { dollarBilling, isRazorpayPaid, razorpayBilling, razorpayPlanCurrency, razorpayPlans } from '../../../../lib/razorpay-billing';
import { stripeBilling } from '../../../../lib/stripe-billing';
import { CurrencyButton } from '../../../currency-button';
import { buyCreditsAction, openBillingAction, razorpayBillingAction } from './actions';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

const liveStates = ['authenticated', 'active', 'pending', 'halted', 'paused'];

const statusMessages: Record<string, string> = {
  checkout: msg('Payment page opened. Your plan updates here as soon as Razorpay confirms the payment, usually within a minute.'),
  unavailable: msg('Billing is unavailable for this request. Check your subscription or try again.'),
  'cancel-scheduled': msg('Cancellation scheduled. You keep your plan until the end of the current billing month.'),
  'credits-added': msg('Payment received. Your AI credits have been added.'),
  'credits-pending': msg('Payment is being confirmed. Your credits appear here within a minute; refresh to check.'),
  'credits-canceled': msg('The credit payment was not completed, so nothing was charged.'),
};

export default async function BillingPage({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{ status?: string; plan?: string }>;
}) {
  const t = await getT();
  const number = new Intl.NumberFormat(t.language === 'en' ? 'en-IN' : t.locale);
  const user = await requireUser();
  const { workspace } = await params;
  const member = await getMembership(user.id, workspace);
  if (!member || (member.role !== 'OWNER' && member.role !== 'ADMIN')) notFound();
  const workspaceId = member.workspace.id;
  const { status, plan: requestedPlan } = await searchParams;

  const razorpay = razorpayBilling();
  const [plan, razorpaySub, stripeAccount, seats, invites, channels, credits] = await Promise.all([
    workspacePlan(prisma, workspaceId),
    prisma.razorpaySubscription.findUnique({ where: { workspaceId } }),
    stripeBilling() ? prisma.billingAccount.findUnique({ where: { workspaceId } }) : null,
    prisma.membership.count({ where: { workspaceId } }),
    prisma.invitation.count({ where: { workspaceId, acceptedAt: null, expiresAt: { gt: new Date() } } }),
    prisma.channel.count({ where: { workspaceId } }),
    prisma.creditAccount.findUnique({
      where: { workspaceId },
      select: { available: true, entries: { take: 20, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] } },
    }),
  ]);
  const current: PlanId | null = plan?.id ?? null;
  const limits = current ? planCatalog[current] : null;
  const subscribed = razorpaySub && liveStates.includes(razorpaySub.status);
  const dollars = dollarBilling();
  // A subscriber keeps the currency they pay in; everyone else sees the one they chose.
  const chosen = parseCurrency((await cookies()).get(currencyCookie)?.value);
  const currency: Currency = subscribed ? razorpayPlanCurrency(razorpaySub.planId) : dollars ? chosen : 'INR';
  const usd = currency === 'USD';
  const show = (net: number) => formatMoney(net, currency);
  const total = (net: number) => formatMoney(withTax(net, currency), currency);
  const razorpayCatalog = razorpay ? razorpayPlans().filter((p) => p.period === 'monthly' && p.currency === currency) : [];
  const gstPercent = Math.round(GST_RATE * 100);
  const wanted = requestedPlan === 'creator' || requestedPlan === 'team' || requestedPlan === 'agency' ? requestedPlan : null;
  const wantedOffer = wanted && !subscribed ? razorpayCatalog.find((entry) => entry.plan === wanted) : null;

  return (
    <>
      <h1>{t('Plan and billing')}</h1>
      {/* Shown only inside the Android/iOS app, where the store rules do not allow selling plans or credits. */}
      <p className="app-only muted-line">{t('Plans and credits can\'t be bought or changed in the app. Your current plan, usage and credit balance are shown below.')}</p>
      {status && statusMessages[status] && <p role="status">{t(statusMessages[status]!)}</p>}
      {wanted && wantedOffer && (<section className="plan-upgrade-banner web-purchase">
          <strong>{t('Complete your {name} subscription', { name: planCatalog[wanted].name })}</strong>
          <p>
            {!usd && `${t('{price} a month + {gstPercent}% GST =', { price: show(planPrice(wanted, currency)), gstPercent })} `}
            {planCatalog[wanted].seats === 1
              ? t('<strong>{total}</strong> a month, {channels} channels and 1 user.', { strong: (text) => <strong>{text}</strong>, total: total(planPrice(wanted, currency)), channels: planCatalog[wanted].channels })
              : t('<strong>{total}</strong> a month, {channels} channels and {seats} team members.', { strong: (text) => <strong>{text}</strong>, total: total(planPrice(wanted, currency)), channels: planCatalog[wanted].channels, seats: planCatalog[wanted].seats })}{' '}
            {t('You pay securely on Razorpay and come back here when it is done.')}
          </p>
          <form action={razorpayBillingAction}>
            <input type="hidden" name="workspace" value={workspace} />
            <input type="hidden" name="plan" value={wanted} />
            <input type="hidden" name="period" value="monthly" />
            <input type="hidden" name="currency" value={currency} />
            <button type="submit" className="primary">{t('Pay {total} and start {name}', { total: total(planPrice(wanted, currency)), name: planCatalog[wanted].name })}</button>
          </form>
        </section>)}
      {wanted && subscribed && <p role="status">{t('This workspace already has an active subscription. Cancel it first to switch plans.')}</p>}

      <section className="my-6 rounded-xl border border-stone-300 bg-white p-5">
        <h2>{current ? t('{name} plan', { name: planCatalog[current].name }) : billingEnforced() ? t('Unlimited (exempt workspace)') : t('No plan limits')}</h2>
        <p className="muted-line">
          {current === 'free' && t('You are on the Free plan. Upgrade to connect more channels and invite your team.')}
          {current && current !== 'free' && razorpaySub?.currentEnd && (razorpaySub.cancelAtCycleEnd
            ? t('Cancelled. Your plan stays active until {date}, then moves to Free.', { date: razorpaySub.currentEnd.toISOString().slice(0, 10) })
            : usd ? t('Renews on {date} for {total}.', { date: razorpaySub.currentEnd.toISOString().slice(0, 10), total: total(planPrice(current, currency)) })
              : t('Renews on {date} for {total} including GST.', { date: razorpaySub.currentEnd.toISOString().slice(0, 10), total: total(planPrice(current, currency)) }))}
          {!current && !billingEnforced() && t('Billing is switched off on this installation, so no plan limits apply.')}
        </p>
        <dl className="plan-usage">
          <div>
            <dt>{t('Channels')}</dt>
            <dd className={limits && channels > limits.channels ? 'over' : ''}>{number.format(channels)}{limits && <> / {limits.channels}</>}</dd>
          </div>
          <div>
            <dt>{invites ? t('Team members (incl. pending invites)') : t('Team members')}</dt>
            <dd className={limits && seats + invites > limits.seats ? 'over' : ''}>{number.format(seats + invites)}{limits && <> / {limits.seats}</>}</dd>
          </div>
        </dl>
        {limits && channels > limits.channels && (<p role="status" className="mt-3">{t('This workspace has more channels than its plan allows, so scheduling is paused.')}{' '}
          {channels - limits.channels === 1 ? t('Upgrade or disconnect 1 channel.') : t('Upgrade or disconnect {count} channels.', { count: channels - limits.channels })}</p>)}
      </section>

      <section className="web-purchase my-6 rounded-xl border border-stone-300 bg-white p-5">
        <h2>{t('Plans')}</h2>
        <p className="muted-line">{usd
            ? t('Billed monthly in US dollars through Razorpay by card, renewing automatically. For customers outside India only; no GST is added.')
            : t('Billed monthly through Razorpay with a card or bank e-mandate, renewing automatically. Prices exclude {gstPercent}% GST.', { gstPercent })}
          {razorpay && !razorpay.live ? ` ${t('Razorpay is in test mode: no real money is charged.')}` : ''}</p>
        {dollars && !subscribed && (<p className="muted-line">
            {usd ? `${t('In India?')} ` : `${t('Outside India?')} `}
            {usd ? <CurrencyButton to="INR">{t('Pay in rupees')}</CurrencyButton> : <CurrencyButton to="USD">{t('Pay in US dollars')}</CurrencyButton>}
          </p>)}
        <div className="plan-choices">
          {planIds.filter((id) => id !== 'free').map((id) => {
            const p = planCatalog[id];
            const offer = razorpayCatalog.find((entry) => entry.plan === id);
            return (
              <div key={id} className={'plan-choice' + (current === id ? ' current' : '')}>
                <strong>{p.name}{current === id ? ` ${t('· current plan')}` : ''}</strong>
                <span>{usd ? t('{price} / month', { price: show(planPrice(id, currency)) }) : t('{price} / month + GST', { price: show(planPrice(id, currency)) })}</span>
                <span className="muted-line">{t('{count} channels', { count: p.channels })} · {p.seats === 1 ? t('1 user') : t('{count} team members', { count: p.seats })}</span>
                {!subscribed && offer && (<form action={razorpayBillingAction}>
                    <input type="hidden" name="workspace" value={workspace} />
                    <input type="hidden" name="plan" value={id} />
                    <input type="hidden" name="period" value="monthly" />
                    <input type="hidden" name="currency" value={currency} />
                    <button type="submit" className="primary">{t('Subscribe for {total}/mo', { total: total(planPrice(id, currency)) })}</button>
                  </form>)}
              </div>
            );
          })}
        </div>
        {subscribed && isRazorpayPaid(razorpaySub.status) && !razorpaySub.cancelAtCycleEnd && (<form action={razorpayBillingAction} className="mt-4">
            <input type="hidden" name="workspace" value={workspace} />
            <p className="muted-line">{t('To change plans, cancel here and subscribe to the new plan once this one ends, or contact support to switch now.')}</p>
            <button name="intent" value="cancel">{t('Cancel at end of billing month')}</button>
          </form>)}
        {razorpaySub?.status === 'created' && razorpaySub.shortUrl && (<p className="mt-4"><a href={razorpaySub.shortUrl}>{t('Finish your pending payment')}</a></p>)}
        {!razorpay && <p className="mt-4">{t('Online payment is not switched on yet.')}</p>}
        {razorpay && !razorpayCatalog.length && <p className="mt-4">{t('Plans are not set up in Razorpay yet.')}</p>}
        {stripeAccount && (<form action={openBillingAction} className="mt-4">
            <input type="hidden" name="workspace" value={workspace} />
            <button name="intent" value="portal">{t('Manage Stripe subscription and invoices')}</button>
          </form>)}
        <p className="mt-4"><Link href="/pricing">{t('Compare all plan features')}</Link></p>
      </section>

      <section className="my-6 rounded-xl border border-stone-300 bg-white p-5">
        <h2>{t('AI credits')}</h2>
        <p><strong>{number.format(credits?.available ?? 0)}</strong> {t('credits available. Credits are used in AI Studio and never expire.')}</p>
        <p className="muted-line">
          {t('Costs: social copy {credits} · image {credits2} · video {credits3} credits. Failed generations are refunded automatically.', { credits: aiQuote('TEXT')?.credits ?? '–', credits2: aiQuote('IMAGE')?.credits ?? '–', credits3: aiQuote('VIDEO')?.credits ?? '–' })}
        </p>
        <div className="plan-choices web-purchase">
          {creditPackIds.map((id) => {
            const pack = creditPacks[id];
            return (
              <div key={id} className="plan-choice">
                <strong>{t('{name} · {credits} credits', { name: pack.name, credits: number.format(pack.credits) })}</strong>
                <span>{show(creditPackPrice(id, currency))}{usd ? '' : ` ${t('+ GST')}`}</span>
                {!usd && <span className="muted-line">{t('{total} including GST', { total: total(creditPackPrice(id, currency)) })}</span>}
                {razorpay && (<form action={buyCreditsAction}>
                    <input type="hidden" name="workspace" value={workspace} />
                    <input type="hidden" name="pack" value={id} />
                    <input type="hidden" name="currency" value={currency} />
                    <button type="submit" className="primary">{t('Buy {credits} credits', { credits: number.format(pack.credits) })}</button>
                  </form>)}
              </div>
            );
          })}
        </div>
        {!razorpay && <p className="mt-3 web-purchase">{t('Buying credits will be available once online payment is switched on.')}</p>}
        <h3 className="mt-6">{t('Credit history')}</h3>
        {credits?.entries.length ? (<ul className="mt-4 divide-y divide-stone-200">
            {credits.entries.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="capitalize">{t(entry.kind.toLowerCase())}</span>
                <time dateTime={entry.createdAt.toISOString()}>{entry.createdAt.toISOString().slice(0, 10)}</time>
                <span className="tabular-nums">{entry.delta > 0 ? '+' : ''}{number.format(entry.delta)}</span>
              </li>
            ))}
          </ul>) : <p className="mt-3">{t('Credit activity will appear here after your first AI job.')}</p>}
      </section>
    </>
  );
}
