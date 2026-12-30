import { canManageTeam, getProvider, metaConfiguration } from '@cadencedesk/data';
import { notFound } from 'next/navigation';
import { getMembership, requireUser } from '../../../../../lib/require-user';
import { msg } from '../../../../../lib/i18n';
import { getT } from '../../../../../lib/i18n-server';

const definitions = [
  { id: 'facebook', name: msg('Facebook & Instagram'), env: ['META_APP_ID', 'META_APP_SECRET'], callback: '/api/connect/meta' },
  { id: 'linkedin', name: 'LinkedIn', env: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'], callback: '/api/connect/linkedin' },
  { id: 'youtube', name: 'YouTube', env: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET'], callback: '/api/connect/youtube' },
  { id: 'x', name: 'X', env: ['X_CLIENT_ID', 'X_CLIENT_SECRET'], callback: '/api/connect/x' },
] as const;

export default async function DeveloperSettings({ params }: { params: Promise<{ workspace: string }> }) {
  const t = await getT();
  const user = await requireUser();
  const { workspace } = await params;
  const membership = await getMembership(user.id, workspace);
  if (!membership || !canManageTeam(membership.role)) notFound();
  const origin = process.env.APP_URL;
  return (
    <>
      <h1>{t('Provider developer settings')}</h1>
      <p>{t('Credentials stay in server environment variables. Copy the exact callback into each provider console.')}</p>
      <div className="developer-grid">
        {definitions.map((item) => {
          const adapter = getProvider(item.id);
          const configured = item.id === 'facebook' ? Boolean(metaConfiguration())
            : Boolean(adapter?.kind === 'oauth' && adapter.configured());
          const callback = origin ? new URL(item.callback, origin).href : `APP_URL${item.callback}`;
          return (
            <section key={item.id}>
              <h2>{t(item.name)}</h2>
              <p role="status">{configured ? t('Configured for per-user OAuth') : t('Configuration required')}</p>
              <dl>
                <dt>{t('Callback URL')}</dt><dd><code>{callback}</code></dd>
                <dt>{t('Required environment variables')}</dt><dd><code>{item.env.join(', ')}</code></dd>
              </dl>
            </section>
          );
        })}
      </div>
      <section>
        <h2>{t('Provider requirements')}</h2>
        <ul>
          <li>{t('YouTube: enable YouTube Data API v3 and request upload plus channel-read scopes. Public apps may require Google verification.')}</li>
          <li>{t('LinkedIn profiles: enable OpenID Connect and Share on LinkedIn with {code}.', { code: <code>w_member_social</code> })}</li>
          <li>{t('LinkedIn Pages: request Community Management API access, enable {code} and {code2}, then set {code3}. Each user sees only Pages their LinkedIn account administers.', { code: <code>r_organization_admin</code>, code2: <code>w_organization_social</code>, code3: <code>LINKEDIN_ORGANIZATION_ENABLED=true</code> })}</li>
          <li>{t('X: enable OAuth 2.0 Authorization Code with PKCE, offline access, and read/write app permissions.')}</li>
        </ul>
      </section>
      <section>
        <h2>{t('Scheduling and content calendar')}</h2>
        <p>{t('Connected destinations use the same durable scheduler. Approve a post, choose an exact time, publish immediately, or use the next workspace posting slot. Scheduled content appears in the workspace Agenda in the configured workspace time zone.')}</p>
      </section>
    </>
  );
}
