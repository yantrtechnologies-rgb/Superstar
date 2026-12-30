import Link from 'next/link';
import { getT } from '../lib/i18n-server';

export default async function NotFound() {
  const t = await getT();
  return (
    <main className="not-found">
      <div style={{ display: 'grid', justifyItems: 'center', gap: '1rem' }}>
        <strong className="gradient-text">404</strong>
        <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>{t('This page could not be found')}</h1>
        <p>{t('It may have moved, or you may not have access to it.')}</p>
        <Link href="/app" className="btn btn-light btn-pill">{t('Back to your workspaces')}</Link>
      </div>
    </main>
  );
}
