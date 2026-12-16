import { createSign } from 'node:crypto';
import { appLinkQuery, notifyWhatsappUsers } from './whatsapp';
import { prisma } from './client';
import { canApprovePosts } from './publishing';

/**
 * Push notifications to the Superstar Android and iOS apps through Firebase Cloud Messaging (HTTP v1).
 * FCM_SERVICE_ACCOUNT_B64 is the Firebase service account JSON, base64-encoded. Everything here is best effort:
 * a notification that cannot be sent never fails the action that triggered it.
 */
type ServiceAccount = { project_id: string; client_email: string; private_key: string };
export type PushMessage = { title: string; body: string; url?: string; /** App icon badge number (posts waiting for this person). */ badge?: number };

function account(): ServiceAccount | null {
  const encoded = process.env.FCM_SERVICE_ACCOUNT_B64;
  if (!encoded) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as Partial<ServiceAccount>;
    return parsed.project_id && parsed.client_email && parsed.private_key ? parsed as ServiceAccount : null;
  } catch {
    return null;
  }
}

export function pushConfigured() { return Boolean(account()); }

let cached: { token: string; expiresAt: number } | undefined;

async function accessToken(sa: ServiceAccount) {
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  });
  const body = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number };
  if (!response.ok || !body.access_token) throw new Error(`FCM auth failed (HTTP ${response.status})`);
  cached = { token: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
  return cached.token;
}

/** The phone with this token now belongs to this user (the app re-sends it on every load; written only on change). */
export async function registerPushDevice(userId: string, token: string, platform: string) {
  const kind = platform === 'ios' ? 'ios' : 'android';
  const current = await prisma.pushDevice.findUnique({ where: { token }, select: { userId: true, lastSeenAt: true } });
  if (current && current.userId === userId && current.lastSeenAt > new Date(Date.now() - 86_400_000)) return;
  await prisma.pushDevice.upsert({
    where: { token },
    create: { token, userId, platform: kind },
    update: { userId, platform: kind, lastSeenAt: new Date() },
  });
}

export async function unregisterPushDevice(userId: string, token: string) {
  await prisma.pushDevice.deleteMany({ where: { token, userId } });
}

/** Sends one notification to every app install of these users. */
export async function notifyUsers(userIds: string[], message: PushMessage) {
  const sa = account();
  const ids = [...new Set(userIds)];
  if (!sa || !ids.length) return;
  try {
    const devices = await prisma.pushDevice.findMany({ where: { userId: { in: ids } }, select: { token: true } });
    if (!devices.length) return;
    const bearer = await accessToken(sa);
    await Promise.all(devices.map(async ({ token }) => {
      const response = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: {
          token,
          notification: { title: message.title.slice(0, 120), body: message.body.slice(0, 400) },
          data: message.url ? { url: message.url } : {},
          android: { priority: 'high', notification: { color: '#123d2e', ...(message.badge !== undefined ? { notification_count: message.badge } : {}) } },
          apns: { payload: { aps: { sound: 'default', ...(message.badge !== undefined ? { badge: message.badge } : {}) } } },
        } }),
      }).catch(() => null);
      if (!response || response.ok) return;
      // Forget the token only when FCM says the token itself is dead (app uninstalled, token rotated or invalid),
      // never for other errors, which would otherwise wipe every device on a bad message.
      const body = await response.json().catch(() => ({})) as { error?: { status?: string; message?: string; details?: { errorCode?: string }[] } };
      const code = body.error?.details?.find((detail) => detail.errorCode)?.errorCode;
      const deadToken = code === 'UNREGISTERED' || response.status === 404
        || (code === 'INVALID_ARGUMENT' && /registration token/i.test(body.error?.message ?? ''));
      if (deadToken) await prisma.pushDevice.deleteMany({ where: { token } });
      else console.error(JSON.stringify({ event: 'push.rejected', status: response.status, code: code ?? body.error?.status }));
    }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'push.send_failed', name: (error as Error)?.name, message: (error as Error)?.message?.slice(0, 200) }));
  }
}

function link(path: string) {
  return process.env.APP_URL ? new URL(path, process.env.APP_URL).href : undefined;
}

/** A post was sent for approval: tell everyone who can approve it, except the person who sent it. */
export async function notifyApprovalNeeded(workspaceId: string, postId: string, actorId: string) {
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId }, select: { slug: true, name: true, memberships: { select: { userId: true, role: true } } },
  });
  if (!workspace) return;
  const reviewers = workspace.memberships.filter((m) => canApprovePosts(m.role) && m.userId !== actorId).map((m) => m.userId);
  // No post text on the lock screen: the details are behind sign-in. The icon badge shows each reviewer how many
  // posts wait for them across their workspaces.
  await Promise.all(reviewers.map(async (reviewer) => notifyUsers([reviewer], {
    title: 'Post waiting for your approval',
    body: `A post in ${workspace.name} needs your review.`,
    url: link(`/app/${workspace.slug}/posts?post=${postId}`),
    badge: await waitingForReview(reviewer),
  })));
  // The same on WhatsApp, for reviewers who linked their number.
  await notifyWhatsappUsers(reviewers, (reviewer) => ({
    name: 'post_approval_needed', body: [workspace.name], linkQuery: appLinkQuery(reviewer, `/app/${workspace.slug}/posts?post=${postId}`),
  })).catch(() => undefined);
}

async function waitingForReview(userId: string) {
  const memberships = await prisma.membership.findMany({ where: { userId }, select: { workspaceId: true, role: true } });
  const workspaceIds = memberships.filter((m) => canApprovePosts(m.role)).map((m) => m.workspaceId);
  return workspaceIds.length ? prisma.post.count({ where: { workspaceId: { in: workspaceIds }, state: 'IN_REVIEW' } }) : 0;
}

/** A post went out (or failed) on a channel: tell whoever submitted, approved or scheduled it and is still a member. */
export async function notifyPublishResult(postId: string, channelName: string, outcome: 'published' | 'failed') {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { workspace: { select: { id: true, slug: true, name: true, memberships: { select: { userId: true } } } } },
  });
  if (!post) return;
  const actors = await prisma.auditEvent.findMany({
    where: { workspaceId: post.workspace.id, subjectId: postId, action: { in: ['post.submitted', 'post.approved', 'post.scheduled'] }, actorId: { not: null } },
    select: { actorId: true },
  });
  const members = new Set(post.workspace.memberships.map((m) => m.userId));
  const recipients = actors.map((a) => a.actorId!).filter((id) => members.has(id));
  await notifyUsers(recipients, outcome === 'published'
    ? { title: `Posted on ${channelName}`, body: `Your post in ${post.workspace.name} is live.`, url: link(`/app/${post.workspace.slug}/posts?post=${postId}`) }
    : { title: `Couldn't post on ${channelName}`, body: `A post in ${post.workspace.name} needs attention. Open Superstar to see why.`, url: link(`/app/${post.workspace.slug}/posts?post=${postId}`) });
  // Failures also go to WhatsApp; a post that simply went out does not need a paid message.
  if (outcome === 'failed') {
    await notifyWhatsappUsers(recipients, (recipient) => ({
      name: 'post_publish_failed', body: [post.workspace.name, channelName], linkQuery: appLinkQuery(recipient, `/app/${post.workspace.slug}/posts?post=${postId}`),
    })).catch(() => undefined);
  }
}