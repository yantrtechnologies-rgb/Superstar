import { listInvitations, listMemberships, planCatalog, prisma, whatsappConfigured, workspacesOnlyOwnedBy } from '@cadencedesk/data';
import Link from 'next/link';
import { readChosenPlan } from '../../lib/chosen-plan';
import { requireUser } from '../../lib/require-user';
import { acceptInvitationAction, createWorkspaceAction, deleteAccountAction, logoutAction, setPasswordAction, whatsappNumberAction } from './actions';
import { SubmitButton } from '../login/submit-button';
import { AppLockSetting } from './app-lock-setting';

export const dynamic = 'force-dynamic';

const messages: Record<string, string> = {
  'oauth-invalid': 'The connection request expired or belongs to a different account. Start again from Channels.',
  'invalid-workspace': 'Enter a valid workspace name and IANA time zone.',
  'invalid-invitation': 'Check the invitation details and try again.',
  'invitation-unavailable': 'This invitation is unavailable for your account.',
  'seat-limit': 'That workspace has used all the team member seats on its plan. Ask its owner to upgrade on the Billing page.',
  'password-saved': 'Password saved. You can now sign in with your email and password.',
  'password-weak': 'Use a password of at least 10 characters.',
  'password-mismatch': 'The two new passwords do not match.',
  'password-current': 'Your current password is incorrect.',
  'workspace-deleted': 'The workspace and everything in it were deleted.',
  'whatsapp-saved': 'WhatsApp number saved. Reminders, approval requests and failed-post alerts will also arrive on WhatsApp.',
  'whatsapp-removed': 'WhatsApp number removed. Superstar will no longer message you on WhatsApp.',
  'whatsapp-invalid': 'Enter the WhatsApp number with its country code, for example +91 98765 43210.',
  'whatsapp-consent': 'Tick the box to agree to get reminders on WhatsApp.',
};

const deleteMessages: Record<string, string> = {
  'delete-email-mismatch': 'That did not match your email address. Nothing was deleted.',
  'delete-subscription-active': 'A workspace below still has a paid plan that renews. Cancel it on that workspace’s billing page on the website first. Nothing was deleted.',
};

export default async function WorkspaceDirectory({ searchParams }: { searchParams: Promise<{ status?: string; intent?: string }> }) {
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
      <h1>Your workspaces</h1>
      <p>{user.email}</p>
      {connecting && <p>Choose a workspace to connect your channels.</p>}
      {status && Object.hasOwn(messages, status) && <p role="status">{messages[status]}</p>}
      {chosenPlan && (
        <section className="plan-upgrade-banner" role="status">
          <strong>Finish your {planCatalog[chosenPlan].name} plan</strong>
          {upgradeable.length ? (
            <>
              <p>Choose the workspace to upgrade. You will go to the secure Razorpay payment page next.</p>
              <ul>
                {upgradeable.map(({ workspace }) => (
                  <li key={workspace.id}><Link className="primary" href={`/app/${workspace.slug}/billing?plan=${chosenPlan}`}>Upgrade {workspace.name}</Link></li>
                ))}
              </ul>
            </>
          ) : <p>Create your workspace below. You will go to the secure Razorpay payment page right after.</p>}
        </section>
      )}
      {memberships.length ? (
        <ul className="workspaces-list">
          {memberships.map(({ workspace, role }) => (
            <li key={workspace.id}>
              <Link href={`/app/${workspace.slug}${connecting ? '/channels' : ''}`}>{workspace.name}</Link>
              <span>{role.toLowerCase()}</span>
            </li>
          ))}
        </ul>
      ) : <p>Create a workspace or accept an invitation to get started.</p>}
      {invitations.length > 0 && (
        <section>
          <h2>Invitations</h2>
          <ul className="workspaces-list">
            {invitations.map((invite) => (
              <li key={invite.id}>
                <span>{invite.workspace.name} · {invite.role.toLowerCase()}</span>
                <form action={acceptInvitationAction}>
                  <input type="hidden" name="invitationId" value={invite.id} />
                  <button type="submit">Accept invitation</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2>Create a workspace</h2>
        <form action={createWorkspaceAction} className="identity-form">
          {connecting && <input type="hidden" name="intent" value="channels" />}
          <label htmlFor="name">Workspace name</label>
          <input id="name" name="name" maxLength={80} required />
          <label htmlFor="timeZone">Time zone</label>
          <input id="timeZone" name="timeZone" defaultValue="UTC" maxLength={100} required aria-describedby="time-zone-help" />
          <p id="time-zone-help">Use an IANA time zone such as Asia/Kolkata.</p>
          <button type="submit" className="primary">Create workspace</button>
        </form>
      </section>
      <AppLockSetting />
      {whatsappConfigured() && (
        <section id="whatsapp">
          <h2>Reminders on WhatsApp</h2>
          <p>
            Superstar can message you on WhatsApp when a post you publish by hand is due, when a post is waiting for your
            approval, and when a scheduled post fails. Messages link to the page in Superstar; they never contain the post
            itself.
          </p>
          <form action={whatsappNumberAction} className="identity-form">
            <label htmlFor="whatsapp-number">Your WhatsApp number, with country code</label>
            <input id="whatsapp-number" name="number" type="tel" inputMode="tel" autoComplete="tel" maxLength={24} placeholder="+91 98765 43210" defaultValue={whatsapp ? `+${whatsapp}` : ''} />
            <label className="check-line">
              <input type="checkbox" name="consent" defaultChecked={Boolean(whatsapp)} /> I agree to get Superstar reminders and alerts on WhatsApp at this number.
            </label>
            <SubmitButton pending="Saving…">{whatsapp ? 'Update WhatsApp number' : 'Save WhatsApp number'}</SubmitButton>
            {whatsapp && <p className="muted-line">To stop WhatsApp reminders, clear the number and save.</p>}
          </form>
        </section>
      )}
      <section>
        <h2>{passwordSet ? 'Change password' : 'Set a password'}</h2>
        <form action={setPasswordAction} className="identity-form">
          <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />
          {passwordSet && <>
            <label htmlFor="current-password">Current password</label>
            <input id="current-password" type="password" name="current" autoComplete="current-password" maxLength={200} required />
          </>}
          <label htmlFor="new-password">New password</label>
          <input id="new-password" type="password" name="password" autoComplete="new-password" minLength={10} maxLength={200} required />
          <label htmlFor="confirm-password">Confirm new password</label>
          <input id="confirm-password" type="password" name="confirm" autoComplete="new-password" minLength={10} maxLength={200} required />
          <SubmitButton pending="Saving…">{passwordSet ? 'Change password' : 'Save password'}</SubmitButton>
        </form>
      </section>
      <p><Link href="/guide">User guide</Link></p>
      <form action={logoutAction}><button type="submit">Sign out</button></form>
      <section id="delete-account" className="danger-zone">
        <h2>Delete account</h2>
        {status && Object.hasOwn(deleteMessages, status) && <p role="alert">{deleteMessages[status]}</p>}
        <p>This permanently deletes your Superstar account and personal details. It cannot be undone.</p>
        {owned.length > 0 && (
          <>
            <p>These workspaces belong only to you, so they are deleted too, with their posts, channels and media:</p>
            <ul>
              {owned.map(({ id, name, _count }) => (
                <li key={id}>
                  <strong>{name}</strong>
                  {_count.memberships > 1 && ` (also used by ${_count.memberships - 1} other ${_count.memberships === 2 ? 'person' : 'people'}, who will lose it)`}
                </li>
              ))}
            </ul>
          </>
        )}
        <p>You also leave any workspace someone else owns. Posts already published on your social accounts stay there.</p>
        <form action={deleteAccountAction} className="identity-form">
          <label htmlFor="confirm-email">Type your email address to confirm</label>
          <input id="confirm-email" name="confirmEmail" type="email" maxLength={254} autoComplete="off" autoCapitalize="none" required placeholder={user.email} />
          <SubmitButton className="btn-danger" pending="Deleting…">Delete my account</SubmitButton>
        </form>
      </section>
    </main>
  );
}
