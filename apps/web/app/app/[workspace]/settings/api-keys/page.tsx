import { canManageTeam, listApiKeys } from '@cadencedesk/data';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../../lib/require-user';
import { revokeKeyAction } from './actions';
import { KeyForm } from './key-form';
import { getT } from '../../../../../lib/i18n-server';

function apiDocs() {
  if (!process.env.API_PUBLIC_URL) return null;
  try {
    const url = new URL(process.env.API_PUBLIC_URL.replace(/\/+$/, '') + '/docs');
    return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

export default async function ApiKeys({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ status?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace }, { status }] = await Promise.all([params, searchParams]);
  const membership = await getMembership(user.id, workspace);
  if (!membership || !canManageTeam(membership.role)) notFound();
  const keys = await listApiKeys(user.id, workspace);
  const docs = apiDocs();
  const date = new Intl.DateTimeFormat(t.locale, { dateStyle: 'medium', timeZone: membership.workspace.timeZone });
  return (
    <>
      <Link href={`/app/${workspace}/settings`}>{t('Back to team settings')}</Link>
      <h1>{t('Workspace API keys')}</h1>
      <p>{t('Use an API key as a bearer token for this workspace. YouTube channels and posts are not available through the API.')}</p>
      {docs && <a href={docs}>{t('Open API documentation')}</a>}
      {status === 'revoked' && <p role="status">{t('API key revoked.')}</p>}
      {status === 'unavailable' && <p role="status">{t('This API key is unavailable.')}</p>}
      <KeyForm workspace={workspace} />
      {keys.length ? <ul className="post-list">{keys.map((key) => (
        <li key={key.id}>
          <article>
            <h2>{key.name}</h2>
            <p><code>{key.prefix}…</code> · {key.scopes.join(', ')}</p>
            <p>{key.revokedAt ? t('Revoked') : key.expiresAt <= new Date() ? t('Expired') : t('Active')} · {t('Expires {date}', { date: date.format(key.expiresAt) })}</p>
            {!key.revokedAt && key.expiresAt > new Date() && <form action={revokeKeyAction}>
              <input type="hidden" name="workspace" value={workspace} />
              <input type="hidden" name="id" value={key.id} />
              <button type="submit">{t('Revoke {name}', { name: key.name })}</button>
            </form>}
          </article>
        </li>
      ))}</ul> : <p>{t('No API keys yet.')}</p>}
    </>
  );
}
