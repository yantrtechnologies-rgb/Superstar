import Link from 'next/link';
import { getT } from '../../../lib/i18n-server';

export default async function LoginError() {
  const t = await getT();
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>{t('Sign-in did not finish')}</h1>
      <p>{t('Go back and try again. If you used an emailed link, request a fresh one and open it from your most recent Superstar email.')}</p>
      <Link href="/login">{t('Back to sign in')}</Link>
    </main>
  );
}
