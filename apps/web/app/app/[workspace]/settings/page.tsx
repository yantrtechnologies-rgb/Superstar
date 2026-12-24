import Link from 'next/link';
import { canManageTeam, invitationRoles, listWorkspaceTeam, ownerInvitationRoles } from '@cadencedesk/data';
import { notFound } from 'next/navigation';
import { requireUser } from '../../../../lib/require-user';
import { timeZoneOptions } from '../../../../lib/time-zones';
import { deleteWorkspaceAction, inviteMemberAction, updateTimeZoneAction } from '../../actions';

const messages: Record<string, string> = {
  invited: 'Invitation sent.',
  'email-unavailable': 'Email delivery requires operator configuration.',
  'email-failed': 'The invitation is active, but email delivery failed. Submit it again to retry.',
  'invitation-unavailable': 'Check your permissions and whether this person is already a member.',
  'seat-limit': 'Your plan has no free team member seats (pending invitations count too). Upgrade on the Billing page to invite more people.',
};

const timeZoneMessages: Record<string, string> = {
  'time-zone-saved': 'Time zone saved.',
  'time-zone-invalid': 'Choose a time zone from the list.',
  'time-zone-denied': 'Only an owner or admin can change the time zone.',
};

const deleteMessages: Record<string, string> = {
  'delete-not-owner': 'Only a workspace owner can delete the workspace.',
  'delete-name-mismatch': 'The name you typed did not match. Type the workspace name exactly to delete it.',
  'delete-subscription-active': 'This workspace has a paid plan that still renews. Cancel it on the Billing page first, then delete the workspace.',
};

export default async function TeamSettings({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requireUser();
  const [{ workspace: slug }, { status }] = await Promise.all([params, searchParams]);
  const team = await listWorkspaceTeam(user.id, slug);
  if (!team) notFound();
  return (
    <>
      <h1>Team settings</h1>
      {canManageTeam(team.role) && <Link href={`/app/${slug}/settings/api-keys`}>Manage API keys</Link>}
      {canManageTeam(team.role) && <p><Link href={`/app/${slug}/settings/developer`}>Provider developer settings</Link></p>}
      <h2>{team.workspace.name}</h2>
      <ul className="workspaces-list">
        {team.workspace.memberships.map(({ user: member, role }) => (
          <li key={member.email}><span>{member.name || member.email}</span><span>{role.toLowerCase()}</span></li>
        ))}
      </ul>
      {canManageTeam(team.role) && (
        <section>
          <h2>Invite a teammate</h2>
          {status && Object.hasOwn(messages, status) && <p role="status">{messages[status]}</p>}
          <form action={inviteMemberAction} className="identity-form">
            <input type="hidden" name="slug" value={slug} />
            <label htmlFor="email">Email address</label>
            <input id="email" name="email" type="email" maxLength={254} required />
            <label htmlFor="role">Workspace role</label>
            <select id="role" name="role" defaultValue="EDITOR">
              {(team.role === 'OWNER' ? ownerInvitationRoles : invitationRoles).map((role) => (
                <option key={role} value={role}>{role.toLowerCase()}</option>
              ))}
            </select>
            <button className="primary" type="submit">Send invitation</button>
          </form>
        </section>
      )}
      {canManageTeam(team.role) && (
        <section id="time-zone">
          <h2>Time zone</h2>
          <p>
            The calendar, posting slots and approval times use this. Changing it doesn&apos;t move posts that are already
            scheduled: they go out at the same moment, shown in the new time zone. Posting slots keep their clock time, so
            10:00 becomes 10:00 in the new time zone.
          </p>
          {status && Object.hasOwn(timeZoneMessages, status) && <p role="status">{timeZoneMessages[status]}</p>}
          <form action={updateTimeZoneAction} className="identity-form">
            <input type="hidden" name="slug" value={slug} />
            <label htmlFor="timeZone">Workspace time zone</label>
            <select id="timeZone" name="timeZone" key={team.workspace.timeZone} defaultValue={team.workspace.timeZone}>
              {timeZoneOptions(team.workspace.timeZone).map((zone) => <option key={zone} value={zone}>{zone}</option>)}
            </select>
            <button className="primary" type="submit">Save time zone</button>
          </form>
        </section>
      )}
      {team.role === 'OWNER' && (
        <section id="delete-workspace" className="danger-zone">
          <h2>Delete workspace</h2>
          <p>
            This permanently deletes <strong>{team.workspace.name}</strong> for everyone: its posts and schedule, connected
            channels, media, reminders, API keys, team and unused AI credits. It cannot be undone. Cancel any paid plan on
            the Billing page first.
          </p>
          {status && Object.hasOwn(deleteMessages, status) && <p role="alert">{deleteMessages[status]}</p>}
          <form action={deleteWorkspaceAction} className="identity-form">
            <input type="hidden" name="slug" value={slug} />
            <label htmlFor="confirmName">Type the workspace name to confirm</label>
            <input id="confirmName" name="confirmName" type="text" maxLength={200} autoComplete="off" required placeholder={team.workspace.name} />
            <button className="danger" type="submit">Delete this workspace</button>
          </form>
        </section>
      )}
    </>
  );
}
