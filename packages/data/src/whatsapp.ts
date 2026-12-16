import { z } from 'zod';
import { prisma } from './client';

/**
 * Reminders by WhatsApp, sent from Superstar's own business number through Meta's WhatsApp Cloud API.
 *
 * WhatsApp only lets a business start a conversation with a message template Meta has approved, so a reminder is the
 * "post_reminder" template (WHATSAPP_TEMPLATE) filled with the channel name, the network and the link to the
 * Reminders page. The post text itself stays in Superstar, like in the email's push notification.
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
  await prisma.user.update({ where: { id: userId }, data: { whatsappNumber: normalized, whatsappOptInAt: new Date() } });
  return 'saved' as const;
}

export type WhatsappResult = 'sent' | 'unavailable' | 'failed';

/**
 * Sends the reminder template. `linkQuery` is what follows "https://<site>/login/for?" in the template's button, so
 * the button opens the Reminders page under the reminded person's own account.
 */
export async function sendWhatsappReminder(to: string, reminder: { channel: string; network: string; linkQuery: string }): Promise<WhatsappResult> {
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
          name: process.env.WHATSAPP_TEMPLATE || 'post_reminder',
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en' },
          components: [
            { type: 'body', parameters: [{ type: 'text', text: text(reminder.channel) }, { type: 'text', text: text(reminder.network) }] },
            { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: reminder.linkQuery }] },
          ],
        },
      }),
    });
    if (response.ok) return 'sent';
    const error = (await response.json().catch(() => null) as { error?: { code?: number; error_subcode?: number; type?: string } } | null)?.error;
    console.error(JSON.stringify({ event: 'whatsapp.send_failed', status: response.status, code: error?.code, subcode: error?.error_subcode, type: error?.type }));
    return 'failed';
  } catch (error) {
    console.error(JSON.stringify({ event: 'whatsapp.send_failed', name: (error as Error)?.name }));
    return 'failed';
  }
}
