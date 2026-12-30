import { connectLinkMetaChoices, WorkspaceAccessError } from '@cadencedesk/data';
import { redirect } from 'next/navigation';
import { saveConnectLinkSelectionAction } from '../actions';
import { getT } from '../../../lib/i18n-server';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('Choose accounts'), robots: { index: false, follow: false }, referrer: 'no-referrer' as const };
}

export default async function ConnectLinkSelection({ searchParams }: { searchParams: Promise<{ selection?: string; status?: string }> }) {
  const t = await getT();
  const { selection = '', status } = await searchParams;
  let choices;
  try {
    choices = await connectLinkMetaChoices(selection);
  } catch (error) {
    if (!(error instanceof WorkspaceAccessError)) throw error;
    redirect('/connect/done?status=invalid');
  }
  const facebook = choices.provider === 'facebook';
  return (
    <main className="identity-shell">
      <p className="wordmark">Superstar</p>
      <h1>{facebook ? t('Choose your Facebook Pages') : t('Choose your Instagram accounts')}</h1>
      <p>{facebook ? t('Tick every Page you want to connect. Only the ones you tick are shared.') : t('Tick every account you want to connect. Only the ones you tick are shared.')}</p>
      {status === 'none' && <p role="status">{facebook ? t('Tick at least one Page.') : t('Tick at least one account.')}</p>}
      <form action={saveConnectLinkSelectionAction} className="identity-form">
        <input type="hidden" name="selection" value={selection} />
        {choices.accounts.map((account) => (
          <label key={account.id} className="channel-choice">
            <input type="checkbox" name="account" value={account.id} /> {account.name}
          </label>
        ))}
        {choices.unavailable.map((account) => (
          <label key={account.id} className="channel-choice" title={account.reason}>
            <input type="checkbox" disabled /> <span>{account.name} <small>{t('— can\'t connect: {reason}', { reason: t(account.reason) })}</small></span>
          </label>
        ))}
        <button type="submit" className="primary">{t('Connect selected accounts')}</button>
      </form>
      <p className="muted-line">{facebook ? t('Missing a Page?') : t('Missing an account?')} {t('Open the link you were sent again, and on Facebook choose "Edit access" and tick it.')}</p>
    </main>
  );
}
