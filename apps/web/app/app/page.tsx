import { listInvitations, listMemberships, planCatalog, prisma, whatsappConfigured, workspacesOnlyOwnedBy } from '@cadencedesk/data';
import Link from 'next/link';
import { readChosenPlan } from '../../lib/chosen-plan';
import { requireUser } from '../../lib/require-user';
import { acceptInvitationAction, createWorkspaceAction, deleteAccountAction, logoutAction, setPasswordAction, whatsappNumberAction } from './actions';
import { SubmitButton } from '../login/submit-button';
import { LanguagePicker } from '../language-picker';
import { AppLockSetting } from './app-lock-setting';
import { msg } from '../../lib/i18n';
import { getT } from '../../lib/i18n-server';

export const dynamic = 'force-dynamic';

const messages: Record<string, string> = {
  'oauth-invalid': msg('The connection request expired or belongs to a different account. Start again from Channels.'),
  'invalid-workspace': msg('Enter a valid workspace name and IANA time zone.'),
  'invalid-invitation': msg('Check the invitation details and try again.'),
  'invitation-unavailable': msg('This invitation is unavailable for your account.'),
  'seat-limit': msg('That workspace has used all the team member seats on its plan. Ask its owner to upgrade on the Billing page.'),
  'password-saved': msg('Password saved. You can now sign in with your email and password.'),
  'password-weak': msg('Use a password of at least 10 characters.'),
  'password-mismatch': msg('The two new passwords do not match.'),
  'password-current': msg('Your current password is incorrect.'),
  'workspace-deleted': msg('The workspace and everything in it were deleted.'),
  'whatsapp-saved': msg('WhatsApp number saved. Reminders, approval requests and failed-post alerts will also arrive on WhatsApp.'),
  'whatsapp-removed': msg('WhatsApp number removed. Superstar will no longer message you on WhatsApp.'),
  'whatsapp-invalid': msg('Enter the WhatsApp number with its country code, for example +91 98765 43210.'),
  'whatsapp-consent': msg('Tick the box to agree to get reminders on WhatsApp.'),
};

const deleteMessages: Record<string, string> = {
  'delete-email-mismatch': msg('That did not match your email address. Nothing was deleted.'),
  'delete-subscription-active': msg('A workspace below still has a paid plan that renews. Cancel it on that workspace’s billing page on the website first. Nothing was deleted.'),
};

export default async function WorkspaceDirectory({ searchParams }: { searchParams: Promise<{ status?: string; intent?: string }> }) {
  const t = await getT();
  const { status, intent } = await searchParams;
  const connecting = intent === 'channels';
  const user = await requireUser(connecting ? '/login?intent=channels' : '/login');
  const [memberships, invitations, account, owned] = await Promise.all([
    listMemberships(user.id),
    listInvitations(user.email),
    prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, whatsappNumber: true, whatsappOptInAt: true } }),
    workspacesOnlyOwnedBy(user.id),
  ]);
  const passwordSet = Boolean(account?.passwordHash);
  const whatsapp = account?.whatsappOptInAt ? account.whatsappNumber : null;
  const chosenPlan = connecting ? null : await readChosenPlan();
  const upgradeable = memberships.filter(({ role }) => role === 'OWNER' || role === 'ADMIN');
  return (
    <main className="identity-shell workspace-directory">
      <Link className="wordmark" href="/">Superstar</Link>
      <h1>{t('Your workspaces')}</h1>
      <p>{user.email}</p>
      {connecting && <p>{t('Choose a workspace to connect your channels.')}</p>}
      {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}</p>}
      {chosenPlan && (<section className="plan-upgrade-banner" role="status">
          <strong>{t('Finish your {name} plan', { name: planCatalog[chosenPlan].name })}</strong>
          {upgradeable.length ? (<>
              <p>{t('Choose the workspace to upgrade. You will go to the secure Razorpay payment page next.')}</p>
              <ul>
                {upgradeable.map(({ workspace }) => (
                  <li key={workspace.id}><Link className="primary" href={`/app/${workspace.slug}/billing?plan=${chosenPlan}`}>{t('Upgrade {name}', { name: workspace.name })}</Link></li>
                ))}
              </ul>
            </>) : <p>{t('Create your workspace below. You will go to the secure Razorpay payment page right after.')}</p>}
        </section>)}
      {memberships.length ? (<ul className="workspaces-list">
          {memberships.map(({ workspace, role }) => (
            <li key={workspace.id}>
              <Link href={`/app/${workspace.slug}${connecting ? '/channels' : ''}`}>{workspace.name}</Link>
              <span>{t(role.toLowerCase())}</span>
            </li>
          ))}
        </ul>) : <p>{t('Create a workspace or accept an invitation to get started.')}</p>}
      {invitations.length > 0 && (<section>
          <h2>{t('Invitations')}</h2>
          <ul className="workspaces-list">
            {invitations.map((invite) => (
              <li key={invite.id}>
                <span>{invite.workspace.name} · {t(invite.role.toLowerCase())}</span>
                <form action={acceptInvitationAction}>
                  <input type="hidden" name="invitationId" value={invite.id} />
                  <button type="submit">{t('Accept invitation')}</button>
                </form>
              </li>
            ))}
          </ul>
        </section>)}
      <section>
        <h2>{t('Create a workspace')}</h2>
        <form action={createWorkspaceAction} className="identity-form">
          {connecting && <input type="hidden" name="intent" value="channels" />}
          <label htmlFor="name">{t('Workspace name')}</label>
          <input id="name" name="name" maxLength={80} required />
          <label htmlFor="timeZone">{t('Time zone')}</label>
          <input id="timeZone" name="timeZone" defaultValue="UTC" maxLength={100} required aria-describedby="time-zone-help" />
          <p id="time-zone-help">{t('Use an IANA time zone such as Asia/Kolkata.')}</p>
          <button type="submit" className="primary">{t('Create workspace')}</button>
        </form>
      </section>
      <section id="language">
        <h2>{t('Language')}</h2>
        <p>{t('Superstar\'s menus, buttons and messages appear in this language. Your posts are not translated.')}</p>
        <LanguagePicker id="account-language" />
      </section>
      <AppLockSetting />
      {whatsappConfigured() && (<section id="whatsapp">
          <h2>{t('Reminders on WhatsApp')}</h2>
          <p>
            {t('Superstar can message you on WhatsApp when a post you publish by hand is due, when a post is waiting for your approval, and when a scheduled post fails. Messages link to the page in Superstar; they never contain the post itself.')}
          </p>
          <form action={whatsappNumberAction} className="identity-form">
            <label htmlFor="whatsapp-number">{t('Your WhatsApp number, with country code')}</label>
            <input id="whatsapp-number" name="number" type="tel" inputMode="tel" autoComplete="tel" maxLength={24} placeholder="+91 98765 43210" defaultValue={whatsapp ? `+${whatsapp}` : ''} />
            <label className="check-line">
              <input type="checkbox" name="consent" defaultChecked={Boolean(whatsapp)} /> {t('I agree to get Superstar reminders and alerts on WhatsApp at this number.')}
            </label>
            <SubmitButton pending={t('Saving…')}>{whatsapp ? t('Update WhatsApp number') : t('Save WhatsApp number')}</SubmitButton>
            {whatsapp && <p className="muted-line">{t('To stop WhatsApp reminders, clear the number and save.')}</p>}
          </form>
        </section>)}
      <section>
        <h2>{passwordSet ? t('Change password') : t('Set a password')}</h2>
        <form action={setPasswordAction} className="identity-form">
          <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />
          {passwordSet && <>
            <label htmlFor="current-password">{t('Current password')}</label>
            <input id="current-password" type="password" name="current" autoComplete="current-password" maxLength={200} required />
          </>}
          <label htmlFor="new-password">{t('New password')}</label>
          <input id="new-password" type="password" name="password" autoComplete="new-password" minLength={10} maxLength={200} required />
          <label htmlFor="confirm-password">{t('Confirm new password')}</label>
          <input id="confirm-password" type="password" name="confirm" autoComplete="new-password" minLength={10} maxLength={200} required />
          <SubmitButton pending={t('Saving…')}>{passwordSet ? t('Change password') : t('Save password')}</SubmitButton>
        </form>
      </section>
      <p><Link href="/guide">{t('User guide')}</Link></p>
      <form action={logoutAction}><button type="submit">{t('Sign out')}</button></form>
      <section id="delete-account" className="danger-zone">
        <h2>{t('Delete account')}</h2>
        {status && Object.hasOwn(deleteMessages, status) && <p role="alert">{t(deleteMessages[status]!)}</p>}
        <p>{t('This permanently deletes your Superstar account and personal details. It cannot be undone.')}</p>
        {owned.length > 0 && (<>
            <p>{t('These workspaces belong only to you, so they are deleted too, with their posts, channels and media:')}</p>
            <ul>
              {owned.map(({ id, name, _count }) => (
                <li key={id}>
                  <strong>{name}</strong>
                  {_count.memberships > 1 && ` ${_count.memberships === 2 ? t('(also used by 1 other person, who will lose it)') : t('(also used by {count} other people, who will lose it)', { count: _count.memberships - 1 })}`}
                </li>
              ))}
            </ul>
          </>)}
        <p>{t('You also leave any workspace someone else owns. Posts already published on your social accounts stay there.')}</p>
        <form action={deleteAccountAction} className="identity-form">
          <label htmlFor="confirm-email">{t('Type your email address to confirm')}</label>
          <input id="confirm-email" name="confirmEmail" type="email" maxLength={254} autoComplete="off" autoCapitalize="none" required placeholder={user.email} />
          <SubmitButton className="btn-danger" pending={t('Deleting…')}>{t('Delete my account')}</SubmitButton>
        </form>
      </section>
    </main>
  );
}
