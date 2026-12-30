import Link from 'next/link';
import { canManageTeam, invitationRoles, listWorkspaceTeam, ownerInvitationRoles } from '@cadencedesk/data';
import { notFound } from 'next/navigation';
import { requireUser } from '../../../../lib/require-user';
import { timeZoneOptions } from '../../../../lib/time-zones';
import { deleteWorkspaceAction, inviteMemberAction, updateTimeZoneAction } from '../../actions';
import { msg } from '../../../../lib/i18n';
import { getT } from '../../../../lib/i18n-server';

const messages: Record<string, string> = {
  invited: msg('Invitation sent.'),
  'email-unavailable': msg('Email delivery requires operator configuration.'),
  'email-failed': msg('The invitation is active, but email delivery failed. Submit it again to retry.'),
  'invitation-unavailable': msg('Check your permissions and whether this person is already a member.'),
  'seat-limit': msg('Your plan has no free team member seats (pending invitations count too). Upgrade on the Billing page to invite more people.'),
};

const timeZoneMessages: Record<string, string> = {
  'time-zone-saved': msg('Time zone saved.'),
  'time-zone-invalid': msg('Choose a time zone from the list.'),
  'time-zone-denied': msg('Only an owner or admin can change the time zone.'),
};

const deleteMessages: Record<string, string> = {
  'delete-not-owner': msg('Only a workspace owner can delete the workspace.'),
  'delete-name-mismatch': msg('The name you typed did not match. Type the workspace name exactly to delete it.'),
  'delete-subscription-active': msg('This workspace has a paid plan that still renews. Cancel it on the Billing page first, then delete the workspace.'),
};

export default async function TeamSettings({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const t = await getT();
  const user = await requireUser();
  const [{ workspace: slug }, { status }] = await Promise.all([params, searchParams]);
  const team = await listWorkspaceTeam(user.id, slug);
  if (!team) notFound();
  return (
    <>
      <h1>{t('Team settings')}</h1>
      {canManageTeam(team.role) && <Link href={`/app/${slug}/settings/api-keys`}>{t('Manage API keys')}</Link>}
      {canManageTeam(team.role) && <p><Link href={`/app/${slug}/settings/developer`}>{t('Provider developer settings')}</Link></p>}
      <h2>{team.workspace.name}</h2>
      <ul className="workspaces-list">
        {team.workspace.memberships.map(({ user: member, role }) => (
          <li key={member.email}><span>{member.name || member.email}</span><span>{t(role.toLowerCase())}</span></li>
        ))}
      </ul>
      {canManageTeam(team.role) && (<section>
          <h2>{t('Invite a teammate')}</h2>
          {status && Object.hasOwn(messages, status) && <p role="status">{t(messages[status]!)}</p>}
          <form action={inviteMemberAction} className="identity-form">
            <input type="hidden" name="slug" value={slug} />
            <label htmlFor="email">{t('Email address')}</label>
            <input id="email" name="email" type="email" maxLength={254} required />
            <label htmlFor="role">{t('Workspace role')}</label>
            <select id="role" name="role" defaultValue="EDITOR">
              {(team.role === 'OWNER' ? ownerInvitationRoles : invitationRoles).map((role) => (
                <option key={role} value={role}>{t(role.toLowerCase())}</option>
              ))}
            </select>
            <button className="primary" type="submit">{t('Send invitation')}</button>
          </form>
        </section>)}
      {canManageTeam(team.role) && (<section id="time-zone">
          <h2>{t('Time zone')}</h2>
          <p>
            {t('The calendar, posting slots and approval times use this. Changing it doesn\'t move posts that are already scheduled: they go out at the same moment, shown in the new time zone. Posting slots keep their clock time, so 10:00 becomes 10:00 in the new time zone.')}
          </p>
          {status && Object.hasOwn(timeZoneMessages, status) && <p role="status">{t(timeZoneMessages[status]!)}</p>}
          <form action={updateTimeZoneAction} className="identity-form">
            <input type="hidden" name="slug" value={slug} />
            <label htmlFor="timeZone">{t('Workspace time zone')}</label>
            <select id="timeZone" name="timeZone" key={team.workspace.timeZone} defaultValue={team.workspace.timeZone}>
              {timeZoneOptions(team.workspace.timeZone).map((zone) => <option key={zone} value={zone}>{zone}</option>)}
            </select>
            <button className="primary" type="submit">{t('Save time zone')}</button>
          </form>
        </section>)}
      {team.role === 'OWNER' && (<section id="delete-workspace" className="danger-zone">
          <h2>{t('Delete workspace')}</h2>
          <p>
            {t('This permanently deletes {name} for everyone: its posts and schedule, connected channels, media, reminders, API keys, team and unused AI credits. It cannot be undone. Cancel any paid plan on the Billing page first.', { name: <strong>{team.workspace.name}</strong> })}
          </p>
          {status && Object.hasOwn(deleteMessages, status) && <p role="alert">{t(deleteMessages[status]!)}</p>}
          <form action={deleteWorkspaceAction} className="identity-form">
            <input type="hidden" name="slug" value={slug} />
            <label htmlFor="confirmName">{t('Type the workspace name to confirm')}</label>
            <input id="confirmName" name="confirmName" type="text" maxLength={200} autoComplete="off" required placeholder={team.workspace.name} />
            <button className="danger" type="submit">{t('Delete this workspace')}</button>
          </form>
        </section>)}
    </>
  );
}
