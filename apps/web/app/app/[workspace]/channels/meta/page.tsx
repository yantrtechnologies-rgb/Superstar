import { metaAccountChoices, WorkspaceAccessError } from '@cadencedesk/data';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '../../../../../lib/require-user';
import { metaConnectionAction } from './actions';
import { getT } from '../../../../../lib/i18n-server';

export default async function MetaAccountSelection({ params, searchParams }: {
  params: Promise<{ workspace: string }>; searchParams: Promise<{ selection?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const { workspace } = await params;
  const { selection = '' } = await searchParams;
  let choices;
  try {
    choices = await metaAccountChoices(user.id, workspace, selection);
  } catch (error) {
    if (!(error instanceof WorkspaceAccessError)) throw error;
    redirect('/app/' + workspace + '/channels?status=meta-unavailable');
  }
  const facebook = choices.provider === 'facebook';
  return (
    <>
      <h1>{facebook ? t('Choose your Facebook Pages') : t('Choose your Instagram accounts')}</h1>
      <p>
        {facebook
          ? choices.accounts.length === 1 ? t('Superstar found 1 Page you can publish to, including Pages in your Meta Business portfolios.') : t('Superstar found {count} Pages you can publish to, including Pages in your Meta Business portfolios.', { count: choices.accounts.length })
          : choices.accounts.length === 1 ? t('Superstar found 1 Instagram account you can publish to, including Pages in your Meta Business portfolios.') : t('Superstar found {count} Instagram accounts you can publish to, including Pages in your Meta Business portfolios.', { count: choices.accounts.length })}{' '}
        {t('Tick every one you want in this workspace.')}
      </p>
      <form action={metaConnectionAction} className="identity-form">
        <input type="hidden" name="intent" value="save" />
        <input type="hidden" name="workspace" value={workspace} />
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
        <button type="submit">{t('Connect selected accounts')}</button>
      </form>
      <Link href={'/app/' + workspace + '/channels'}>{t('Cancel')}</Link>

      <section className="identity-form" aria-labelledby="missing-heading">
        <h2 id="missing-heading">{facebook ? t('Missing a Page?') : t('Missing an account?')}</h2>
        <p>
          {t('Facebook only shares the Pages you ticked the first time you allowed Superstar, and quietly reuses that choice afterwards. To add another Page:')}
        </p>
        <ol>
          <li>{t('Choose <strong>Reconnect and choose Pages</strong> below.', { strong: (text) => <strong>{text}</strong> })}</li>
          <li>{t('In the Facebook window, choose <strong>Edit access</strong> (or <strong2>Edit previous settings</strong2>) instead of continuing straight away.', { strong: (text) => <strong>{text}</strong>, strong2: (text) => <strong>{text}</strong> })}</li>
          <li>{facebook
              ? t('Tick every Page you want, or <strong>Opt in to all current and future Pages</strong>, then continue.', { strong: (text) => <strong>{text}</strong> })
              : t('Tick every Page you want (and its linked Instagram account), or <strong>Opt in to all current and future Pages</strong>, then continue.', { strong: (text) => <strong>{text}</strong> })}</li>
        </ol>
        <p>
          {t('If Facebook never offers that choice, remove Superstar under Facebook <a>Settings → Business integrations</a>, then reconnect. Facebook will then ask for the Pages from scratch.', { a: (text) => <a href="https://www.facebook.com/settings/?tab=business_tools" target="_blank" rel="noreferrer">{text}</a> })}
        </p>
        <form action={metaConnectionAction}>
          <input type="hidden" name="intent" value="connect" />
          <input type="hidden" name="workspace" value={workspace} />
          <input type="hidden" name="provider" value={choices.provider} />
          <button type="submit">{t('Reconnect and choose Pages')}</button>
        </form>
        {facebook && (<p>
            <small>
              {t('Personal Facebook profiles can\'t be connected: since 2018 Facebook lets apps publish only to Pages, not to personal timelines.')}
            </small>
          </p>)}
      </section>
    </>
  );
}
