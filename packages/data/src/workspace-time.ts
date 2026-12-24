import { DateTime } from 'luxon';
import { prisma } from './client';
import { WorkspaceAccessError } from './errors';
import { canManageTeam } from './workspaces';

const localFormat = "yyyy-MM-dd'T'HH:mm";

/**
 * Reads a date and time typed as wall-clock time in a workspace's time zone. Returns null when it is not a real time
 * there, including one skipped when the clocks go forward. A time that happens twice means the first one.
 */
export function workspaceTimeToDate(local: string, timeZone: string): Date | null {
  const time = DateTime.fromFormat(local, localFormat, { zone: timeZone });
  if (!time.isValid || time.toFormat(localFormat) !== local) return null;
  return new Date(Math.min(...time.getPossibleOffsets().map((instant) => instant.toMillis())));
}

/** The value a datetime-local input needs to show this moment in a workspace's time zone. */
export function dateToWorkspaceTime(date: Date, timeZone: string) {
  return DateTime.fromJSDate(date, { zone: timeZone }).toFormat(localFormat);
}

/** Owners and admins can change the time zone. Scheduled posts keep the exact moment they were set for. */
export async function updateWorkspaceTimeZone(userId: string, slug: string, timeZone: string) {
  const membership = await prisma.membership.findFirst({
    where: { userId, workspace: { slug } }, select: { role: true, workspaceId: true },
  });
  if (!membership || !canManageTeam(membership.role)) {
    throw new WorkspaceAccessError('Only an owner or admin can change the time zone.');
  }
  await prisma.workspace.update({
    where: { id: membership.workspaceId },
    data: { timeZone, auditEvents: { create: { actorId: userId, action: 'workspace.time-zone-changed' } } },
  });
}
