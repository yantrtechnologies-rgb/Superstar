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
      await smtp.sendMail({ from, to: message.to, subject: message.subject, text: message.text, html: message.html });
      return 'sent';
    }
    const response = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: message.to, subject: message.subject, text: message.text, html: message.html }),
    });
    return response.ok ? 'sent' : 'failed';
  } catch (error) {
    console.error(JSON.stringify({ event: 'email.send_failed', transport, name: (error as Error)?.name, code: (error as { code?: string }).code }));
    return 'failed';
  }
}
