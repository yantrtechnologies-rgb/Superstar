import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { createTransport, type Transporter } from 'nodemailer';

/**
 * One way to send every Superstar email (sign-in links, invitations, reminders). In order of preference:
 * - Amazon SES, when SES_REGION is set: sends as EMAIL_FROM (an address on the domain verified in SES) using the
 *   server's own AWS role, so no email password or key is stored anywhere.
 * - SMTP (for example Gmail with an app password), when SMTP_HOST, SMTP_USER and SMTP_PASSWORD are set.
 * - Resend, when RESEND_API_KEY is set.
 */
export type EmailMessage = { to: string; subject: string; text: string; html: string };
export type EmailResult = 'sent' | 'unavailable' | 'failed';

export function emailTransport(): 'ses' | 'smtp' | 'resend' | null {
  const { SES_REGION, SMTP_HOST, SMTP_USER, SMTP_PASSWORD, RESEND_API_KEY } = process.env;
  if (SES_REGION && process.env.EMAIL_FROM) return 'ses';
  if (SMTP_HOST && SMTP_USER && SMTP_PASSWORD) return 'smtp';
  if (RESEND_API_KEY) return 'resend';
  return null;
}

/** The From address: EMAIL_FROM, or the SMTP account itself. */
export function emailFrom() {
  const transport = emailTransport();
  return process.env.EMAIL_FROM || (transport === 'smtp' ? `Superstar <${process.env.SMTP_USER}>` : undefined);
}

/** Where replies go: EMAIL_REPLY_TO, a mailbox a person reads. Mail people can answer is trusted more than no-reply mail. */
function replyTo() {
  const address = process.env.EMAIL_REPLY_TO?.trim();
  return address && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address) ? address : undefined;
}

const lastAlert = new Map<string, number>();

/**
 * Emails the Superstar operator about something only they can fix (for example the Gemini balance running out), at
 * most once an hour per kind of problem. Goes to OPERATOR_ALERT_EMAIL, or else the mailbox the SMTP settings send from.
 */
export async function sendOperatorAlert(key: string, subject: string, text: string): Promise<EmailResult | 'skipped'> {
  const to = process.env.OPERATOR_ALERT_EMAIL || process.env.SMTP_USER;
  if (!to || !to.includes('@')) return 'skipped';
  const now = Date.now();
  if (now - (lastAlert.get(key) ?? 0) < 60 * 60_000) return 'skipped';
  lastAlert.set(key, now);
  const html = `<div style="font-family:Arial,sans-serif;color:#202623;max-width:560px"><p style="font-weight:bold">Superstar alert</p>`
    + `<p style="font-size:18px;font-weight:bold">${subject.replace(/[&<>"']/g, '')}</p>`
    + text.split('\n\n').map((part) => `<p>${part.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)}</p>`).join('')
    + '</div>';
  return sendEmail({ to, subject: `[Superstar alert] ${subject}`, text, html });
}

let smtp: Transporter | undefined;
let ses: SESv2Client | undefined;

export async function sendEmail(message: EmailMessage): Promise<EmailResult> {
  const transport = emailTransport();
  const from = emailFrom();
  if (!transport || !from) return 'unavailable';
  try {
    if (transport === 'ses') {
      ses ??= new SESv2Client({ region: process.env.SES_REGION });
      await ses.send(new SendEmailCommand({
        FromEmailAddress: from,
        Destination: { ToAddresses: [message.to] },
        ...(replyTo() ? { ReplyToAddresses: [replyTo()!] } : {}),
        Content: { Simple: {
          Subject: { Data: message.subject, Charset: 'UTF-8' },
          Body: { Text: { Data: message.text, Charset: 'UTF-8' }, Html: { Data: message.html, Charset: 'UTF-8' } },
        } },
      }), { abortSignal: AbortSignal.timeout(15_000) });
      return 'sent';
    }
    if (transport === 'smtp') {
      const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = process.env;
      const port = Number(SMTP_PORT || 465);
      smtp ??= createTransport({ host: SMTP_HOST, port, secure: port === 465, auth: { user: SMTP_USER!, pass: SMTP_PASSWORD!.replace(/\s+/g, '') } });
      await smtp.sendMail({ from, to: message.to, replyTo: replyTo(), subject: message.subject, text: message.text, html: message.html });
      return 'sent';
    }
    const response = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: message.to, subject: message.subject, text: message.text, html: message.html, ...(replyTo() ? { reply_to: replyTo() } : {}) }),
    });
    return response.ok ? 'sent' : 'failed';
  } catch (error) {
    console.error(JSON.stringify({ event: 'email.send_failed', transport, name: (error as Error)?.name, code: (error as { code?: string }).code }));
    return 'failed';
  }
}
