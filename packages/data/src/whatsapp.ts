import { z } from 'zod';
import { prisma } from './client';

/**
 * Reminders by WhatsApp, sent from Superstar's own business number through Meta's WhatsApp Cloud API.
 *
 * WhatsApp only lets a business start a conversation with a message template Meta has approved, so every message here
 * is one of four templates, each ending in an "Open ..." button whose link is https://<site>/login/for?{{1}}:
 *   post_reminder          a post to publish by hand is due        (channel name, network)
 *   superstar_welcome      someone linked their WhatsApp number    (no variables)
 *   post_approval_needed   a post waits for this person's approval (workspace name)
 *   post_publish_failed    a scheduled post failed on a channel    (workspace name, channel name)
 * No post text is ever sent: the details stay behind sign-in, like in the push notifications.
 *
 * Settings: WHATSAPP_PHONE_NUMBER_ID (the sender number's ID in Meta, not the phone number itself) and WHATSAPP_TOKEN
 * (a system-user token with whatsapp_business_messaging). People receive reminders only after they add their number
 * and tick the box agreeing to be messaged.
 */
export function whatsappConfigured() {
  return Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_TOKEN);
}

/** Digits with country code (E.164 without the plus), or null when it is not a plausible mobile number. */
export function normalizeWhatsappNumber(input: string) {
  const trimmed = input.trim();
  if (!/^\+?[\d\s().-]{8,24}$/.test(trimmed)) return null;
  let digits = trimmed.replace(/\D/g, '');
  // A bare ten-digit Indian mobile number: add the country code people leave off.
  if (!trimmed.startsWith('+') && /^[6-9]\d{9}$/.test(digits)) digits = `91${digits}`;
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}

export class WhatsappNumberError extends Error {}

/** Saves (or, with an empty number, removes) the WhatsApp number reminders go to. Saving needs the person's consent. */
export async function setWhatsappNumber(userId: string, input: { number: string; consent: boolean }) {
  const { number, consent } = z.object({ number: z.string().max(40), consent: z.boolean() }).parse(input);
  if (!number.trim()) {
    await prisma.user.update({ where: { id: userId }, data: { whatsappNumber: null, whatsappOptInAt: null } });
    return 'removed' as const;
  }
  const normalized = normalizeWhatsappNumber(number);
  if (!normalized) throw new WhatsappNumberError('Enter the number with its country code, for example +91 98765 43210.');
  if (!consent) throw new WhatsappNumberError('Tick the box to agree to get reminders on WhatsApp.');
  const before = await prisma.user.findUnique({ where: { id: userId }, select: { whatsappNumber: true, whatsappOptInAt: true } });
  await prisma.user.update({ where: { id: userId }, data: { whatsappNumber: normalized, whatsappOptInAt: new Date() } });
  // Greet a newly linked number once; saving the same number again stays quiet.
  if (before?.whatsappNumber !== normalized || !before.whatsappOptInAt) {
    await sendWhatsappTemplate(normalized, { name: 'superstar_welcome', body: [], linkQuery: appLinkQuery(userId, '/app') });
  }
  return 'saved' as const;
}

export type WhatsappResult = 'sent' | 'unavailable' | 'failed';

/** What follows "https://<site>/login/for?" in a template's button: opens `path` under that person's own account. */
export function appLinkQuery(userId: string, path: string) {
  return `user=${userId}&next=${encodeURIComponent(path)}`;
}

/** The reminder that a post to publish by hand is due. */
export function sendWhatsappReminder(to: string, reminder: { channel: string; network: string; linkQuery: string }) {
  return sendWhatsappTemplate(to, { name: process.env.WHATSAPP_TEMPLATE || 'post_reminder', body: [reminder.channel, reminder.network], linkQuery: reminder.linkQuery });
}

/** Sends a template to each of these people who linked a WhatsApp number and agreed to be messaged there. */
export async function notifyWhatsappUsers(userIds: string[], message: (userId: string) => { name: string; body: string[]; linkQuery: string }) {
  if (!whatsappConfigured() || !userIds.length) return;
  const people = await prisma.user.findMany({
    where: { id: { in: [...new Set(userIds)] }, whatsappNumber: { not: null }, whatsappOptInAt: { not: null } }, select: { id: true, whatsappNumber: true },
  });
  await Promise.all(people.map(({ id, whatsappNumber }) => sendWhatsappTemplate(whatsappNumber!, message(id))));
}

/** Sends one approved template: `body` fills its {{1}}, {{2}}... and `linkQuery` its button link. */
export async function sendWhatsappTemplate(to: string, template: { name: string; body: string[]; linkQuery: string }): Promise<WhatsappResult> {
  const { WHATSAPP_PHONE_NUMBER_ID: sender, WHATSAPP_TOKEN: token } = process.env;
  if (!sender || !token || !/^\d{6,20}$/.test(sender)) return 'unavailable';
  const version = /^v\d+\.\d+$/.test(process.env.META_GRAPH_VERSION ?? '') ? process.env.META_GRAPH_VERSION! : 'v23.0';
  // Template variables cannot hold line breaks, tabs or runs of spaces.
  const text = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 120) || '-';
  try {
    const response = await fetch(`https://graph.facebook.com/${version}/${sender}/messages`, {
      method: 'POST', signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', to, type: 'template',
        template: {
          name: template.name,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en' },
          components: [
            ...(template.body.length ? [{ type: 'body', parameters: template.body.map((value) => ({ type: 'text', text: text(value) })) }] : []),
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: template.linkQuery }] },
          ],
        },
      }),
    });
    if (response.ok) return 'sent';
    const error = (await response.json().catch(() => null) as { error?: { code?: number; error_subcode?: number; type?: string } } | null)?.error;
    console.error(JSON.stringify({ event: 'whatsapp.send_failed', template: template.name, status: response.status, code: error?.code, subcode: error?.error_subcode, type: error?.type }));
    return 'failed';
  } catch (error) {
    console.error(JSON.stringify({ event: 'whatsapp.send_failed', name: (error as Error)?.name }));
    return 'failed';
  }
}
