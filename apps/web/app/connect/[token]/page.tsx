import { connectLinkPreview } from '@cadencedesk/data';
import { startConnectLinkAction } from '../actions';
import { getT } from '../../../lib/i18n-server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Connect your account'), robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
}

export default async function ConnectLinkPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ status?: string }>;
}) {
  const t = await getT();
  const [{ token }, { status }] = await Promise.all([params, searchParams]);
  const link = await connectLinkPreview(token);
  if (!link) {
    return (
      <main className="identity-shell">
        <p className="wordmark">Superstar</p>
        <h1>{t('This link is no longer valid')}</h1>
        <p>{t('Connect links expire after 7 days and can be revoked. Ask whoever sent it to you for a new one.')}</p>
      </main>
    );
  }
  const network = link.providerName;
  // The site the client actually signs in on, which differs from the product name for Pages, Instagram and YouTube.
  const site = ({ facebook: 'Facebook', instagram: 'Facebook', 'instagram-direct': 'Instagram', linkedin: 'LinkedIn', 'linkedin-pages': 'LinkedIn', youtube: 'Google', x: 'X' } as Record<string, string>)[link.provider] ?? network;
  const accounts = link.provider === 'facebook' ? 'Facebook Pages' : `${network} account`;
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>{t('Connect your {network} to {workspaceName}', { network, workspaceName: link.workspaceName })}</h1>
      {link.label && <p>{t('Prepared for')} <strong>{link.label}</strong>.</p>}
      <section className="panel">
        <ul className="connect-link-points">
          <li><strong>{t('Only continue if you know and trust {workspaceName}.', { workspaceName: link.workspaceName })}</strong> {t('They sent you this link.')}</li>
          <li>{t('{workspaceName} will be able to schedule and publish posts to the {accounts} you connect, from their Superstar workspace.', { workspaceName: link.workspaceName, accounts })}</li>
          <li>{t('You don\'t need a Superstar account, and Superstar never sees your {site} password: you sign in on {site}\'s own page.', { site })}</li>
          <li>{t('You can remove the access at any time in your {site} settings, or ask {workspaceName} to disconnect it.', { site, workspaceName: link.workspaceName })}</li>
        </ul>
      </section>
      {status === 'busy' && <p role="status">{t('Too many attempts with this link. Wait 10 minutes and try again.')}</p>}
      <form action={startConnectLinkAction} className="identity-form">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="primary">{t('Continue to {site}', { site })}</button>
      </form>
      <p className="muted-line">
        {(link.provider === 'facebook' || link.provider === 'instagram') && `${t('On Facebook, choose "Edit access" and tick every Page you want to connect.')} `}
        {t('Not what you expected? Close this page and nothing is connected. This link works until {date}.', { date: link.expiresAt.toUTCString().slice(0, 16) })}
      </p>
    </main>
  );
}
