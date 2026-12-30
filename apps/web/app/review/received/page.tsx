import { getT } from '../../../lib/i18n-server';

export const metadata = { robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function ReviewReceived({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const t = await getT();
  const { status } = await searchParams;
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>{status === 'invalid' ? t('Review response unavailable') : t('Changes requested')}</h1>
      <p>{status === 'invalid' ? t('Open the review link again to submit feedback.') : t('Your feedback is available to the workspace team.')}</p>
    </main>
  );
}
