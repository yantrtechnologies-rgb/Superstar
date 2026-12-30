import Link from 'next/link';
import { getT } from '../../lib/i18n-server';

export async function GuideNav() {
  const t = await getT();
  return (
    <nav className="public-nav" aria-label={t('Guide navigation')}>
      <Link href="/" className="wordmark">Superstar</Link>
      <div><Link href="/guide">{t('Topics')}</Link><Link href="/app" className="btn btn-outline btn-pill">{t('Open Superstar')}</Link></div>
    </nav>
  );
}
