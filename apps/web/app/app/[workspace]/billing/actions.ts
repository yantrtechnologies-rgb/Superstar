'use server';

import { workspaceSlug } from '@cadencedesk/contracts';
import {
  attachCreditPaymentLink, canManageTeam, creditPackIds, creditPackPrice, findMembership, prisma, startCreditPurchase, withTax,
  type CreditPackId,
} from '@cadencedesk/data';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { chosenPlanCookie } from '../../../../lib/chosen-plan';
import { parseCurrency } from '../../../../lib/currency';
import { requireUser } from '../../../../lib/require-user';
import { cancelRazorpaySubscription, createCreditPaymentLink, createRazorpayCheckout, dollarBilling, razorpayBilling } from '../../../../lib/razorpay-billing';
import { createSubscriptionCheckout, interval, paidPlan, stripeBilling } from '../../../../lib/stripe-billing';

/** The currency shown next to the button that was pressed; dollars only while dollar plans are set up. */
function formCurrency(form: FormData) {
  const currency = parseCurrency(form.get('currency'));
  return currency === 'USD' && !dollarBilling() ? null : currency;
}

export async function razorpayBillingAction(form: FormData) {
  const user = await requireUser();
  const slug = workspaceSlug.safeParse(form.get('workspace'));
  if (!slug.success) redirect('/app');
  const path = '/app/' + slug.data + '/billing';
  const billing = razorpayBilling();
  const member = await findMembership(user.id, slug.data);
  if (!member || !canManageTeam(member.role)) redirect('/app');
  if (!billing) redirect(path + '?status=unavailable');
  let url: string | null = null;
  try {
    if (form.get('intent') === 'cancel') {
      const cancelled = await cancelRazorpaySubscription(billing, user.id, member.workspace.id);
      url = path + (cancelled ? '?status=cancel-scheduled' : '?status=unavailable');
    } else {
      const plan = paidPlan.safeParse(form.get('plan'));
      const period = interval.safeParse(form.get('period'));
      const currency = formCurrency(form);
      if (plan.success && period.success && currency) {
        url = await createRazorpayCheckout(billing, user.id, member.workspace.id, plan.data, period.data, currency);
        if (url) (await cookies()).delete(chosenPlanCookie);
      }
    }
  } catch {
    redirect(path + '?status=unavailable');
  }
  redirect(url ?? path + '?status=unavailable');
}

export async function buyCreditsAction(form: FormData) {
  const user = await requireUser();
  const slug = workspaceSlug.safeParse(form.get('workspace'));
  if (!slug.success) redirect('/app');
  const path = '/app/' + slug.data + '/billing';
  const billing = razorpayBilling();
  const pack = z.enum(creditPackIds as [CreditPackId, ...CreditPackId[]]).safeParse(form.get('pack'));
  const currency = formCurrency(form);
  if (!billing || !pack.success || !currency) redirect(path + '?status=unavailable');
  let url: string | null = null;
  try {
    // In paise or cents.
    const amount = withTax(creditPackPrice(pack.data, currency), currency) * 100;
    const purchase = await startCreditPurchase(user.id, slug.data, pack.data, amount, currency);
    const link = await createCreditPaymentLink(billing, purchase);
    await attachCreditPaymentLink(purchase.id, link.id, link.url);
    url = link.url;
  } catch {
    redirect(path + '?status=unavailable');
  }
  redirect(url ?? path + '?status=unavailable');
}

export async function openBillingAction(form: FormData) {
  const user = await requireUser();
  const slug = workspaceSlug.safeParse(form.get('workspace'));
  if (!slug.success) redirect('/app');
  const path = '/app/' + slug.data + '/billing';
  const billing = stripeBilling();
  const member = await findMembership(user.id, slug.data);
  if (!member || !canManageTeam(member.role)) redirect('/app');
  if (!billing) redirect(path + '?status=unavailable');

  let url: string | null = null;
  try {
    if (form.get('intent') === 'portal') {
      const account = await prisma.billingAccount.findUnique({ where: { workspaceId: member.workspace.id } });
      if (account) {
        const session = await billing.stripe.billingPortal.sessions.create({
          customer: account.stripeCustomerId, return_url: billing.origin + path,
        });
        url = session.url;
      }
    } else {
      const plan = paidPlan.safeParse(form.get('plan'));
      const period = interval.safeParse(form.get('period'));
      if (plan.success && period.success) {
        url = await createSubscriptionCheckout(billing, user.id, member.workspace.id, slug.data, plan.data, period.data);
      }
    }
  } catch {
    redirect(path + '?status=unavailable');
  }
  redirect(url ?? path + '?status=unavailable');
}
