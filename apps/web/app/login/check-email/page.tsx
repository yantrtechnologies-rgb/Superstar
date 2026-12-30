import Link from 'next/link';
import { getT } from '../../../lib/i18n-server';

export default async function CheckEmail() {
  const t = await getT();
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>{t('Check your inbox')}</h1>
      <p>{t('We sent you an email with a link. Open it within 15 minutes to confirm your email address and sign in.')}</p>
      <p>{t('Can\'t find it? Check your spam folder, or sign in with your password again to get a new link.')}</p>
      <Link href="/login">{t('Use another email address')}</Link>
    </main>
  );
}
