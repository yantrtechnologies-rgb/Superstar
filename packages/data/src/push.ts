import { createSign } from 'node:crypto';
import { prisma } from './client';

/**
 * Push notifications to the Superstar Android and iOS apps through Firebase Cloud Messaging (HTTP v1).
 * FCM_SERVICE_ACCOUNT_B64 is the Firebase service account JSON, base64-encoded. Everything here is best effort:
 * a notification that cannot be sent never fails the action that triggered it.
 */
type ServiceAccount = { project_id: string; client_email: string; private_key: string };
export type PushMessage = { title: string; body: string; url?: string };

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

export async function registerPushDevice(userId: string, token: string, platform: string) {
  if (!/^[\w:.-]{20,4096}$/.test(token)) throw new Error('Invalid push token');
  const kind = platform === 'ios' ? 'ios' : 'android';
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
          android: { priority: 'high', notification: { color: '#123d2e' } },
          apns: { payload: { aps: { sound: 'default' } } },
        } }),
      }).catch(() => null);
      // The app was uninstalled or the token rotated: forget it.
      if (response && (response.status === 404 || response.status === 400)) {
        const body = await response.json().catch(() => ({})) as { error?: { status?: string } };
        if (response.status === 404 || body.error?.status === 'INVALID_ARGUMENT') await prisma.pushDevice.deleteMany({ where: { token } });
      }
    }));
  } catch (error) {
    console.error(JSON.stringify({ event: 'push.send_failed', name: (error as Error)?.name, message: (error as Error)?.message?.slice(0, 200) }));
  }
}

function link(path: string) {
  return process.env.APP_URL ? new URL(path, process.env.APP_URL).href : undefined;
}

function preview(text: string) {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > 90 ? line.slice(0, 89) + '…' : line;
}

/** A post was sent for approval: tell everyone who can approve it, except the person who sent it. */
export async function notifyApprovalNeeded(workspaceId: string, postId: string, actorId: string) {
  const [workspace, revision] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: workspaceId }, select: { slug: true, name: true, memberships: { select: { userId: true, role: true } } } }),
    prisma.postRevision.findFirst({ where: { postId }, orderBy: { number: 'desc' }, select: { content: true } }),
  ]);
  if (!workspace) return;
  const reviewers = workspace.memberships.filter((m) => ['OWNER', 'ADMIN', 'REVIEWER'].includes(m.role) && m.userId !== actorId).map((m) => m.userId);
  await notifyUsers(reviewers, {
    title: `Post waiting for your approval · ${workspace.name}`,
    body: preview(revision?.content ?? 'A new post is ready for review.'),
    url: link(`/app/${workspace.slug}/posts`),
  });
}

/** A post went out (or failed) on a channel: tell whoever submitted or approved it. */
export async function notifyPublishResult(postId: string, channelName: string, outcome: 'published' | 'failed', detail?: string | null) {
  const post = await prisma.post.findUnique({
    where: { id: postId },
    select: { workspace: { select: { id: true, slug: true, name: true } }, revisions: { orderBy: { number: 'desc' }, take: 1, select: { content: true } } },
  });
  if (!post) return;
  const actors = await prisma.auditEvent.findMany({
    where: { workspaceId: post.workspace.id, subjectId: postId, action: { in: ['post.submitted', 'post.approved', 'post.scheduled'] }, actorId: { not: null } },
    select: { actorId: true },
  });
  const text = preview(post.revisions[0]?.content ?? '');
  await notifyUsers(actors.map((a) => a.actorId!), outcome === 'published'
    ? { title: `Posted on ${channelName}`, body: text, url: link(`/app/${post.workspace.slug}/posts`) }
    : { title: `Couldn't post on ${channelName}`, body: (detail ?? 'Open Superstar to see why and try again.').slice(0, 200), url: link(`/app/${post.workspace.slug}/posts`) });
}
