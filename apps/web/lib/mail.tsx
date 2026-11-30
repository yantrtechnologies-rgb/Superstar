import { sendEmail } from '@cadencedesk/data';
import { Body, Button, Container, Head, Html, Preview, render, Text } from 'react-email';
import { emailConfig } from './auth-config';

/** Sign-in links and invitations. Sent through Amazon SES, SMTP or Resend, whichever is configured (see sendEmail). */
export async function deliverEmail(to: string, subject: string, heading: string, message: string, url: string, button: string) {
  if (!emailConfig()) throw new Error('Email delivery is unavailable');
  const text = `${heading}\n\n${message}\n\n${button}: ${url}`;
  const body = (
      <Html lang="en">
        <Head />
        <Preview>{heading}</Preview>
        <Body style={{ backgroundColor: '#f6f5f0', fontFamily: 'Arial, sans-serif', color: '#202623' }}>
          <Container style={{ padding: '32px', backgroundColor: '#ffffff' }}>
            <Text style={{ fontWeight: 'bold' }}>Superstar</Text>
            <Text style={{ fontSize: '24px', fontWeight: 'bold' }}>{heading}</Text>
            <Text>{message}</Text>
            <Button href={url} style={{ backgroundColor: '#acf0d3', color: '#153c2f', padding: '12px 18px' }}>
              {button}
            </Button>
            <Text style={{ color: '#6b6f6d', fontSize: '12px' }}>
              Superstar by XOLNET TECHNOLOGIES PRIVATE LIMITED, Sambalpur, Odisha, India. You received this because someone
              used this address on Superstar. If that wasn&apos;t you, you can ignore this email.
            </Text>
          </Container>
        </Body>
      </Html>
  );
  const result = await sendEmail({ to, subject, text, html: await render(body) });
  if (result !== 'sent') throw new Error('Email delivery was rejected');
}
