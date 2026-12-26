import { randomUUID } from 'node:crypto';
import { Prisma, type WorkspaceRole } from '@prisma/client';
import { prisma } from './client';

export const invitationRoles = ['EDITOR', 'REVIEWER', 'VIEWER'] as const;
export const ownerInvitationRoles = ['ADMIN', ...invitationRoles] as const;
type InvitationRole = (typeof ownerInvitationRoles)[number];

export function canManageTeam(role: WorkspaceRole) {
  return role === 'OWNER' || role === 'ADMIN';
}

export function canInvite(role: WorkspaceRole, invitedRole: WorkspaceRole) {
  return (canManageTeam(role) && invitationRoles.some((allowed) => allowed === invitedRole))
    || (role === 'OWNER' && invitedRole === 'ADMIN');
}

export { WorkspaceAccessError } from './errors';
import { WorkspaceAccessError } from './errors';
import { assertSeatCapacity } from './plans';
import { deleteWorkspaceFiles } from './assets';

export function findMembership(userId: string, slug: string) {
  return prisma.membership.findFirst({
    where: { userId, workspace: { slug } },
    include: { workspace: true },
  });
}

export function listMemberships(userId: string) {
  return prisma.membership.findMany({
    where: { userId },
    include: { workspace: true },
    orderBy: [{ workspace: { name: 'asc' } }, { workspaceId: 'asc' }],
  });
}

export async function createWorkspace(userId: string, name: string, timeZone: string) {
  const prefix = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  return prisma.workspace.create({
    data: {
      name,
      slug: `${prefix || 'workspace'}-${randomUUID().slice(0, 8)}`,
      timeZone,
      memberships: { create: { userId, role: 'OWNER' } },
      auditEvents: { create: { actorId: userId, action: 'workspace.created' } },
    },
  });
}

/** Why a workspace could not be deleted: not the owner, the typed name did not match, or a paid plan still renews. */
export class WorkspaceDeletionError extends Error {
  constructor(readonly reason: 'not-owner' | 'name-mismatch' | 'subscription-active') {
    super(reason);
  }
}

/**
 * Permanently deletes a workspace and everything in it (posts, channels, media, members, keys, credits). Only an
 * owner can do it, by typing the workspace name, and only once any paid plan has been cancelled so it stops renewing.
 */
export async function deleteWorkspace(userId: string, slug: string, typedName: string) {
  const membership = await prisma.membership.findFirst({
    where: { userId, workspace: { slug } },
    select: {
      role: true,
      workspace: {
        select: {
          id: true, name: true, ...billingState,
        },
      },
    },
  });
  if (!membership || membership.role !== 'OWNER') throw new WorkspaceDeletionError('not-owner');
  const { workspace } = membership;
  if (typedName.trim() !== workspace.name.trim()) throw new WorkspaceDeletionError('name-mismatch');
  if (stillRenews(workspace)) throw new WorkspaceDeletionError('subscription-active');
  // Every table that belongs to a workspace cascades from it, so one delete removes it all.
  await prisma.workspace.delete({ where: { id: workspace.id } });
  console.info(JSON.stringify({ event: 'workspace.deleted', workspaceId: workspace.id, actorId: userId }));
  await deleteWorkspaceFiles(workspace.id);
  return workspace.name;
}

const billingState = {
  razorpaySubscription: { select: { status: true, cancelAtCycleEnd: true } },
  billingAccount: { select: { status: true, cancelAtPeriodEnd: true } },
} as const;

/** Whether a paid plan would keep charging after its workspace is gone. */
function stillRenews({ razorpaySubscription: rzp, billingAccount: stripe }: {
  razorpaySubscription: { status: string; cancelAtCycleEnd: boolean } | null;
  billingAccount: { status: string | null; cancelAtPeriodEnd: boolean } | null;
}) {
  return Boolean((rzp && ['active', 'authenticated', 'pending'].includes(rzp.status) && !rzp.cancelAtCycleEnd)
    || (stripe?.status && ['active', 'trialing', 'past_due'].includes(stripe.status) && !stripe.cancelAtPeriodEnd));
}

/** Workspaces nobody else owns: they are deleted together with this person's account. */
export function workspacesOnlyOwnedBy(userId: string) {
  return prisma.workspace.findMany({
    where: {
      memberships: { some: { userId, role: 'OWNER' }, none: { userId: { not: userId }, role: 'OWNER' } },
    },
    select: { id: true, name: true, _count: { select: { memberships: true } }, ...billingState },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
}

/** Why an account could not be deleted: the typed email did not match, or a workspace's paid plan still renews. */
export class AccountDeletionError extends Error {
  constructor(readonly reason: 'email-mismatch' | 'subscription-active') {
    super(reason);
  }
}

/**
 * Permanently deletes a person's account after they type its email address, with every workspace only they own.
 * They leave workspaces that belong to someone else, which stay as they are. Apple and Google require this in the app.
 */
export async function deleteAccount(userId: string, typedEmail: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user || typedEmail.trim().toLowerCase() !== user.email.toLowerCase()) throw new AccountDeletionError('email-mismatch');
  const owned = await workspacesOnlyOwnedBy(userId);
  // Checked for all of them first, so nothing is deleted unless everything can be.
  if (owned.some(stillRenews)) throw new AccountDeletionError('subscription-active');
  const ids = owned.map(({ id }) => id);
  await prisma.$transaction([
    prisma.workspace.deleteMany({ where: { id: { in: ids } } }),
    // These name the person without a database link, so they would otherwise stay behind.
    prisma.invitation.deleteMany({ where: { email: user.email } }),
    prisma.verificationToken.deleteMany({ where: { identifier: user.email } }),
    prisma.creditPurchase.updateMany({ where: { userId }, data: { userId: null } }),
    // Sessions, sign-in identities, memberships, API keys and phones cascade from the user.
    prisma.user.delete({ where: { id: userId } }),
  ]);
  console.info(JSON.stringify({ event: 'account.deleted', userId, workspaceIds: ids }));
  for (const id of ids) await deleteWorkspaceFiles(id);
  return user.email;
}

export function listInvitations(email: string) {
  return prisma.invitation.findMany({
    where: { email, acceptedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, role: true, workspace: { select: { name: true } } },
  });
}

export function listWorkspaceTeam(userId: string, slug: string) {
  return prisma.membership.findFirst({
    where: { userId, workspace: { slug } },
    select: {
      role: true,
      workspace: {
        select: {
          name: true,
          slug: true,
          timeZone: true,
          memberships: {
            orderBy: { createdAt: 'asc' },
            select: { role: true, user: { select: { email: true, name: true } } },
          },
        },
      },
    },
  });
}

export async function inviteMember(userId: string, slug: string, email: string, role: InvitationRole) {
  return prisma.$transaction(async (tx) => {
    const membership = await tx.membership.findFirst({
      where: { userId, workspace: { slug } },
      include: { workspace: true },
    });
    if (!membership || !canInvite(membership.role, role)) {
      throw new WorkspaceAccessError('You do not have permission to send this invitation.');
    }
    const { workspace } = membership;
    const alreadyMember = await tx.membership.findFirst({ where: { workspaceId: workspace.id, user: { email } } });
    if (alreadyMember) throw new WorkspaceAccessError('This person already belongs to the workspace.');
    await assertSeatCapacity(tx, workspace.id, { invitingEmail: email });
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const invitation = await tx.invitation.upsert({
      where: { workspaceId_email: { workspaceId: workspace.id, email } },
      update: { invitedById: userId, role, expiresAt, acceptedAt: null },
      create: { workspaceId: workspace.id, invitedById: userId, role, email, expiresAt },
    });
    await tx.auditEvent.create({
      data: { workspaceId: workspace.id, actorId: userId, action: 'invitation.sent', subjectId: invitation.id },
    });
    return { name: workspace.name, invitationId: invitation.id };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function acceptInvitation(userId: string, invitationId: string) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } });
    if (!user?.emailVerified) throw new WorkspaceAccessError('Verify your email before accepting an invitation.');
    const now = new Date();
    const pending = { id: invitationId, email: user.email, acceptedAt: null, expiresAt: { gt: now } };
    const invitation = await tx.invitation.findFirst({ where: pending, include: { workspace: true } });
    if (!invitation || !canInvite('OWNER', invitation.role)) {
      throw new WorkspaceAccessError('This invitation is unavailable for your account.');
    }
    const claimed = await tx.invitation.updateMany({ where: { ...pending, role: invitation.role }, data: { acceptedAt: now } });
    if (!claimed.count) throw new WorkspaceAccessError('This invitation changed. Refresh and try again.');
    const { workspace } = invitation;
    if (!(await tx.membership.findUnique({ where: { workspaceId_userId: { workspaceId: workspace.id, userId } } }))) {
      await assertSeatCapacity(tx, workspace.id, { joining: true });
    }
    await tx.membership.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId } },
      update: {},
      create: { workspaceId: workspace.id, userId, role: invitation.role },
    });
    await tx.auditEvent.create({
      data: { workspaceId: workspace.id, actorId: userId, action: 'invitation.accepted', subjectId: invitation.id },
    });
    return workspace;
  });
}
