import { assertChannelCapacity } from './plans';
import { notifyApprovalNeeded } from './push';
import { Prisma, type PostState, type WorkspaceRole } from '@prisma/client';
import { prisma } from './client';
import { findNextPostingSlot } from './next-slot';
import { uploadPostAsset } from './assets';
import { ProviderConfigurationError, type ProviderId } from './provider-contract';
import { getProvider, validateProviderPost } from './providers';
import { canManageTeam, WorkspaceAccessError } from './workspaces';

const serializable = { isolationLevel: Prisma.TransactionIsolationLevel.Serializable };

export function canWritePosts(role: WorkspaceRole) {
  return canManageTeam(role) || role === 'EDITOR';
}

export function canApprovePosts(role: WorkspaceRole) {
  return canManageTeam(role) || role === 'REVIEWER';
}

async function requireScope(tx: Prisma.TransactionClient, userId: string, slug: string) {
  const member = await tx.membership.findFirst({ where: { userId, workspace: { slug } } });
  if (!member) throw new WorkspaceAccessError('Workspace is unavailable.');
  return member;
}

export async function connectChannel(userId: string, slug: string, providerId: ProviderId, channelId: string) {
  const scoped = await requireScope(prisma, userId, slug);
  if (!canManageTeam(scoped.role)) throw new WorkspaceAccessError('You cannot connect channels.');
  const provider = getProvider(providerId);
  if (!provider || provider.kind !== 'bot') throw new ProviderConfigurationError('Use the provider authorization flow.');
  const channel = await provider.discover(slug, channelId);
  return prisma.$transaction(async (tx) => {
    const { workspaceId, role } = await requireScope(tx, userId, slug);
    if (!canManageTeam(role)) throw new WorkspaceAccessError('You cannot connect channels.');
    await assertChannelCapacity(tx, workspaceId, [{ provider: providerId, externalId: channelId }]);
    await tx.channel.upsert({
      where: { workspaceId_provider_externalId: { workspaceId, provider: providerId, externalId: channelId } },
      create: { workspaceId, provider: providerId, externalId: channelId, ...channel },
      update: channel,
    });
    await tx.auditEvent.create({ data: { workspaceId, actorId: userId, action: 'channel.connected' } });
  }, serializable);
}

export async function listChannels(userId: string, slug: string) {
  const channels = await prisma.channel.findMany({
    where: { workspace: { slug, memberships: { some: { userId } } } },
    orderBy: { name: 'asc' },
    include: { credential: { select: { accessExpiresAt: true, refreshToken: true, refreshExpiresAt: true, revokedAt: true } } },
  });
  const now = new Date();
  return channels.map(({ credential, ...channel }) => ({
    ...channel,
    // Short-lived access (YouTube: an hour) is renewed when it is next needed, so its expiry alone means nothing to the person.
    credential: credential && {
      needsReconnect: Boolean(credential.revokedAt) || (credential.accessExpiresAt <= now
        && (!credential.refreshToken || Boolean(credential.refreshExpiresAt && credential.refreshExpiresAt <= now))),
    },
  }));
}

export function listPosts(userId: string, slug: string, scheduledOnly = false, groupId?: string) {
  return prisma.post.findMany({
    where: {
      workspace: { slug, memberships: { some: { userId } } },
      ...(scheduledOnly ? { scheduledAt: { not: null } } : {}),
      ...(groupId ? { destinations: { some: { channel: { clientGroupId: groupId } } } } : {}),
    },
    orderBy: scheduledOnly ? { scheduledAt: 'asc' } : { createdAt: 'desc' },
    include: {
      revisions: { orderBy: { number: 'desc' }, take: 1, include: { asset: { select: { type: true } } } },
      destinations: { include: { channel: true }, orderBy: { id: 'asc' } },
      reviewLinks: {
        orderBy: { expiresAt: 'desc' },
        select: { id: true, revision: true, expiresAt: true, revokedAt: true },
      },
      editorialComments: { orderBy: { createdAt: 'asc' }, select: { id: true, action: true, body: true, revision: true } },
      tags: { include: { tag: true } },
    },
  });
}

export class DraftRequestConflictError extends Error {}

type FollowUpDraft = { text: string; delayMinutes: number };

export async function savePost(
  userId: string, slug: string, content: string, postId?: string, revision?: number,
  media?: { bytes: Uint8Array<ArrayBuffer>; type: string }, followUp?: FollowUpDraft | null, createRequestKey?: string,
) {
  if (followUp && (!followUp.text.trim() || followUp.text.length > 2000
    || !Number.isInteger(followUp.delayMinutes) || followUp.delayMinutes < 1 || followUp.delayMinutes > 10_080)) {
    throw new WorkspaceAccessError('Use follow-up text and a delay between 1 and 10,080 minutes.');
  }
  const followUpData = followUp === undefined ? {} : {
    followUpText: followUp?.text.trim() ?? null, followUpDelayMinutes: followUp?.delayMinutes ?? null,
  };

  if (createRequestKey && (postId || revision !== undefined || media)) {
    throw new WorkspaceAccessError('The request key can only create a text draft.');
  }
  if (!content.trim() || content.length > 4096) throw new WorkspaceAccessError('Use 1–4,096 characters.');
  const scoped = await requireScope(prisma, userId, slug);
  if (!canWritePosts(scoped.role)) throw new WorkspaceAccessError('You cannot edit drafts.');
  const uploaded = media ? await uploadPostAsset(scoped.workspaceId, media.bytes, media.type) : null;
  return prisma.$transaction(async (tx) => {
    const { workspaceId, role } = await requireScope(tx, userId, slug);
    if (!canWritePosts(role)) throw new WorkspaceAccessError('You cannot edit drafts.');
    if (scoped.workspaceId !== workspaceId) throw new WorkspaceAccessError('Workspace is unavailable.');
    const asset = uploaded ? await tx.asset.create({ data: { workspaceId, ...uploaded } }) : null;
    if (createRequestKey) {
      const created = await tx.post.createMany({ data: { workspaceId, createRequestKey }, skipDuplicates: true });
      const post = await tx.post.findUniqueOrThrow({ where: { workspaceId_createRequestKey: { workspaceId, createRequestKey } } });
      if (created.count) {
        await tx.postRevision.create({ data: { postId: post.id, number: 1, content, ...followUpData } });
      } else {
        const original = await tx.postRevision.findUniqueOrThrow({ where: { postId_number: { postId: post.id, number: 1 } } });
        if (original.content !== content || original.followUpText !== (followUp?.text.trim() ?? null)
          || original.followUpDelayMinutes !== (followUp?.delayMinutes ?? null)) {
          throw new DraftRequestConflictError('The idempotency key was already used for another draft.');
        }
      }
      return post;
    }
    if (!postId || revision === undefined) {
      return tx.post.create({ data: { workspaceId, revisions: { create: { number: 1, content, assetId: asset?.id, ...followUpData } } } });
    }
    const updated = await tx.post.updateMany({
      where: { id: postId, workspaceId, revision, state: { in: ['DRAFT', 'IN_REVIEW', 'APPROVED'] } },
      data: { state: 'DRAFT', revision: { increment: 1 } },
    });
    if (!updated.count) throw new WorkspaceAccessError('This draft changed or is unavailable.');
    const current = await tx.postRevision.findUniqueOrThrow({ where: { postId_number: { postId, number: revision } } });
    await tx.postRevision.create({
            data: {
        postId, number: revision + 1, content, assetId: asset?.id ?? current.assetId,
        followUpText: current.followUpText, followUpDelayMinutes: current.followUpDelayMinutes, ...followUpData,
      },
    });
    return tx.post.findUniqueOrThrow({ where: { id: postId } });
  }, createRequestKey ? undefined : serializable);
}

export async function transitionPost(
  userId: string, slug: string, postId: string, revision: number, state: 'IN_REVIEW' | 'APPROVED', targets: string[] = [],
) {
  let submittedIn: string | undefined;
  await prisma.$transaction(async (tx) => {
    const { workspaceId, role } = await requireScope(tx, userId, slug);
    if (state === 'IN_REVIEW') submittedIn = workspaceId;
    const approve = state === 'APPROVED';
    if (approve ? !canApprovePosts(role) : !canWritePosts(role)) {
      throw new WorkspaceAccessError('You cannot change this post status.');
    }
    const previous: PostState = approve ? 'IN_REVIEW' : 'DRAFT';
    const updated = await tx.post.updateMany({ where: { id: postId, workspaceId, revision, state: previous }, data: { state } });
    if (!updated.count) throw new WorkspaceAccessError('This draft changed or is unavailable.');
    if (approve) {
      await tx.approval.create({ data: { postId, revision, reviewerId: userId } });
    } else {
      const channelIds = [...new Set(targets)].sort();
      const channels = await tx.channel.findMany({
        where: { workspaceId, id: { in: channelIds } },
        select: { provider: true },
      });
      if (!channels.length || channels.length > 20 || channels.length !== channelIds.length) {
        throw new WorkspaceAccessError('Choose available workspace channels.');
      }
      const draft = await tx.postRevision.findUniqueOrThrow({
        where: { postId_number: { postId, number: revision } },
      });
      const asset = draft.assetId ? await tx.asset.findUnique({ where: { id: draft.assetId }, select: { type: true } }) : null;
      for (const channel of channels) validateProviderPost(channel.provider, draft.content, asset?.type);
      if (draft.followUpText && !channels.some((channel) => getProvider(channel.provider)?.reply)) {
        throw new ProviderConfigurationError('Select a Discord destination for the follow-up.');
      }
      await tx.postRevision.update({
        where: { postId_number: { postId, number: revision } }, data: { channelIds },
      });
    }
    await tx.auditEvent.create({
      data: { workspaceId, actorId: userId, subjectId: postId, action: approve ? 'post.approved' : 'post.submitted' },
    });
  }, serializable);
  // Reviewers get a push notification on the mobile app (best effort, after the change is saved).
  if (submittedIn) void notifyApprovalNeeded(submittedIn, postId, userId).catch(() => undefined);
}

export async function scheduleApprovedPost(
  tx: Prisma.TransactionClient, workspaceId: string, actorId: string,
  postId: string, revision: number, targets: string[], requestedAt: Date | 'next',
) {
  const channelIds = [...new Set(targets)].sort();
  if (channelIds.length < 1 || channelIds.length > 20 || (requestedAt !== 'next' && !Number.isFinite(requestedAt.getTime()))) {
    throw new WorkspaceAccessError('Select between 1 and 20 destinations and a valid date.');
  }
  const [channels, approval] = await Promise.all([
    tx.channel.findMany({ where: { workspaceId, id: { in: channelIds } }, select: { id: true, provider: true } }),
    tx.approval.findFirst({ where: { postId, revision, version: { post: { workspaceId } } }, include: { version: true } }),
  ]);
  if (channels.length !== channelIds.length || !approval) {
    throw new WorkspaceAccessError('The approval or selected channels are unavailable.');
  }
  // Post to any of the approved channels. A post approved without channels (for example one written by the AI
  // writer) takes the channels chosen now, after checking the post suits each network.
  const approved = approval.version.channelIds;
  if (approved.length) {
    if (!channelIds.every((id) => approved.includes(id))) {
      throw new WorkspaceAccessError('Choose from the channels this post was approved for.');
    }
  } else {
    await checkPostFitsChannels(tx, approval.version, channels);
    await tx.postRevision.update({ where: { postId_number: { postId, number: revision } }, data: { channelIds } });
  }
  const scheduledAt = requestedAt === 'next' ? await findNextPostingSlot(tx, workspaceId, channelIds) : requestedAt;
  const changed = await tx.post.updateMany({
    where: { id: postId, workspaceId, state: 'APPROVED', revision },
    data: { state: 'SCHEDULED', scheduledAt },
  });
  if (!changed.count) throw new WorkspaceAccessError('This approval is no longer current.');
  for (const channelId of channelIds) {
    await tx.destination.create({
      data: { postId, channelId, revision, outbox: { create: { dueAt: scheduledAt } } },
    });
  }
  await tx.auditEvent.create({ data: { workspaceId, actorId, subjectId: postId, action: 'post.scheduled' } });
}

/** Throws ProviderConfigurationError when the post (text and first media file) does not suit one of the networks. */
async function checkPostFitsChannels(
  tx: Prisma.TransactionClient, version: { content: string; mediaIds: string[]; assetId: string | null }, channels: { provider: string }[],
) {
  const first = version.mediaIds[0] ?? version.assetId;
  const media = first ? await tx.asset.findUnique({ where: { id: first }, select: { type: true } }) : null;
  for (const channel of channels) validateProviderPost(channel.provider, version.content, media?.type);
}

/**
 * Approves a post awaiting approval for the chosen channels and, optionally, schedules it right away
 * ('now', a date, or the channels' next free posting slot).
 */
export async function approveForChannels(
  userId: string, slug: string, postId: string, revision: number, targets: string[], when: Date | 'next' | null,
) {
  const channelIds = [...new Set(targets)].sort();
  if (channelIds.length < 1 || channelIds.length > 20) throw new WorkspaceAccessError('Choose at least one channel.');
  await prisma.$transaction(async (tx) => {
    const { workspaceId, role } = await requireScope(tx, userId, slug);
    if (!canApprovePosts(role)) throw new WorkspaceAccessError('You cannot approve posts.');
    const post = await tx.post.findFirst({ where: { id: postId, workspaceId, revision, state: 'IN_REVIEW' } });
    if (!post) throw new WorkspaceAccessError('This post changed or is no longer awaiting approval.');
    const channels = await tx.channel.findMany({ where: { workspaceId, id: { in: channelIds } }, select: { provider: true } });
    if (channels.length !== channelIds.length) throw new WorkspaceAccessError('Choose available workspace channels.');
    const version = await tx.postRevision.findUniqueOrThrow({ where: { postId_number: { postId, number: revision } } });
    await checkPostFitsChannels(tx, version, channels);
    await tx.postRevision.update({ where: { postId_number: { postId, number: revision } }, data: { channelIds } });
  }, serializable);
  await transitionPost(userId, slug, postId, revision, 'APPROVED');
  if (when) await schedulePost(userId, slug, postId, revision, channelIds, when);
}

export async function schedulePost(
  userId: string, slug: string, postId: string, revision: number, targets: string[], requestedAt: Date | 'next',
) {
  return prisma.$transaction(async (tx) => {
    const { workspaceId, role } = await requireScope(tx, userId, slug);
    if (!canWritePosts(role)) throw new WorkspaceAccessError('You cannot schedule posts.');
    await scheduleApprovedPost(tx, workspaceId, userId, postId, revision, targets, requestedAt);
  }, serializable);
}

export async function cancelPost(userId: string, slug: string, postId: string) {
  return prisma.$transaction(async (tx) => {
    const { workspaceId, role } = await requireScope(tx, userId, slug);
    if (!canWritePosts(role)) throw new WorkspaceAccessError('You cannot cancel posts.');
    const canceled = await tx.destination.updateMany({
      where: { postId, state: 'SCHEDULED', post: { workspaceId } },
      data: { state: 'CANCELED' },
    });
    if (!canceled.count) throw new WorkspaceAccessError('There are no pending destinations to cancel.');
    const remaining = await tx.destination.count({ where: { postId, state: { not: 'CANCELED' } } });
    if (!remaining) await tx.post.update({ where: { id: postId }, data: { state: 'CANCELED' } });
    await tx.auditEvent.create({ data: { workspaceId, actorId: userId, subjectId: postId, action: 'post.canceled' } });
  }, serializable);
}
