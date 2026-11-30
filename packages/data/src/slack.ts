import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './client';
import { assertChannelCapacity } from './plans';
import { type OAuthProviderAdapter, ProviderConfigurationError, retryAfter, type PublishingImage, type PublishResult } from './provider-contract';
import { openToken, sealToken, vaultConfigured } from './token-vault';
import { canManageTeam, WorkspaceAccessError } from './workspaces';

/**
 * Slack: the workspace manager installs the Superstar Slack app and picks the channel on Slack's own screen
 * (the incoming-webhook scope). Each pick becomes one Superstar channel. Posts go out with the app's bot token through
 * chat.postMessage, and images through Slack's external file upload.
 */
const provider = 'slack';
const api = 'https://slack.com/api';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const binding = (workspaceId: string, channelId: string) => `${provider}/${workspaceId}/${channelId}`;
// Bot tokens without token rotation do not expire.
const neverExpires = new Date('9999-12-31T00:00:00Z');
const scopes = 'incoming-webhook,chat:write,chat:write.public,files:write';

function settings() {
  const { APP_URL, SLACK_CLIENT_ID: clientId, SLACK_CLIENT_SECRET: clientSecret } = process.env;
  if (!APP_URL || !clientId || !clientSecret || !vaultConfigured()) return null;
  try {
    const origin = new URL(APP_URL);
    if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) return null;
    return { clientId, clientSecret, callback: new URL('/api/connect/slack', origin).href };
  } catch { return null; }
}

export function slackConfigured() { return Boolean(settings()); }

async function manager(tx: Prisma.TransactionClient, userId: string, workspaceId: string) {
  const membership = await tx.membership.findUnique({ where: { workspaceId_userId: { workspaceId, userId } } });
  if (!membership || !canManageTeam(membership.role)) throw new WorkspaceAccessError('You cannot manage this connection.');
}

export async function beginSlackConnection(userId: string, slug: string) {
  const workspace = await prisma.workspace.findUnique({ where: { slug } });
  if (!workspace) throw new WorkspaceAccessError('Workspace unavailable.');
  await manager(prisma, userId, workspace.id);
  const config = settings();
  if (!config) throw new ProviderConfigurationError('Slack requires operator configuration.');
  const state = randomBytes(32).toString('base64url');
  await prisma.oAuthState.create({ data: {
    hash: digest(state), provider, userId, workspaceId: workspace.id, expiresAt: new Date(Date.now() + 10 * 60_000),
  } });
  const url = new URL('https://slack.com/oauth/v2/authorize');
  url.search = new URLSearchParams({ client_id: config.clientId, scope: scopes, redirect_uri: config.callback, state }).toString();
  return url.href;
}

type SlackAccess = {
  ok?: boolean; error?: string; access_token?: string; bot_user_id?: string;
  team?: { id?: string; name?: string };
  incoming_webhook?: { channel?: string; channel_id?: string };
};

export async function completeSlackConnection(userId: string, state: string, code?: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) throw new ProviderConfigurationError('Invalid Slack connection request.');
  const where = { hash: digest(state), provider, userId, expiresAt: { gt: new Date() } };
  const grant = await prisma.oAuthState.findFirst({ where, include: { workspace: true } });
  if (!grant || !(await prisma.oAuthState.deleteMany({ where })).count) throw new ProviderConfigurationError('Slack connection expired.');
  await manager(prisma, userId, grant.workspaceId);
  const slug = grant.workspace.slug;
  if (!code) return { slug, reason: 'oauth-canceled' as const };
  const config = settings();
  if (!config) return { slug, reason: 'slack-unavailable' as const };
  const response = await fetch(`${api}/oauth.v2.access`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, code, redirect_uri: config.callback }),
  }).catch(() => null);
  const body = await response?.json().catch(() => ({})) as SlackAccess | undefined;
  const channelId = body?.incoming_webhook?.channel_id;
  if (!body?.ok || !body.access_token || !channelId || !/^[A-Z0-9]{6,20}$/.test(channelId)) {
    console.error(JSON.stringify({ event: 'slack.connect_failed', status: response?.status, error: body?.error }));
    return { slug, reason: 'slack-unavailable' as const };
  }
  const name = `${(body.incoming_webhook?.channel ?? '#channel').replace(/^#?/, '#')} · ${body.team?.name ?? 'Slack'}`.slice(0, 120);
  const externalId = `${body.team?.id ?? 'T'}/${channelId}`;
  await prisma.$transaction(async (tx) => {
    await manager(tx, userId, grant.workspaceId);
    await assertChannelCapacity(tx, grant.workspaceId, [{ provider, externalId }]);
    const channel = await tx.channel.upsert({
      where: { workspaceId_provider_externalId: { workspaceId: grant.workspaceId, provider, externalId } },
      create: { workspaceId: grant.workspaceId, provider, externalId, name },
      update: { name },
    });
    const values = {
      accessToken: sealToken(body.access_token!, binding(grant.workspaceId, channel.id) + '/access'),
      accessExpiresAt: neverExpires, refreshToken: null, refreshExpiresAt: null, revokedAt: null,
    };
    await tx.providerCredential.upsert({ where: { channelId: channel.id }, create: { channelId: channel.id, ...values }, update: values });
    await tx.auditEvent.create({ data: { workspaceId: grant.workspaceId, actorId: userId, subjectId: channel.id, action: 'channel.oauth_connected' } });
  });
  return { slug, reason: 'saved' as const };
}

export async function disconnectSlack(userId: string, slug: string, channelId: string) {
  await prisma.$transaction(async (tx) => {
    const channel = await tx.channel.findFirst({ where: { id: channelId, provider, workspace: { slug } } });
    if (!channel) throw new WorkspaceAccessError('Connection unavailable.');
    await manager(tx, userId, channel.workspaceId);
    await tx.providerCredential.deleteMany({ where: { channelId } });
    await tx.auditEvent.create({ data: { workspaceId: channel.workspaceId, actorId: userId, subjectId: channel.id, action: 'channel.oauth_disconnected' } });
  });
}

async function slackToken(channelId: string, workspaceId: string) {
  const current = await prisma.providerCredential.findFirst({ where: { channelId, channel: { workspaceId, provider } } });
  if (!current || current.revokedAt) return null;
  return openToken(current.accessToken, binding(workspaceId, channelId) + '/access');
}

type SlackReply = { ok?: boolean; error?: string; ts?: string; permalink?: string; upload_url?: string; file_id?: string; files?: { id?: string }[] };

async function call(method: string, token: string, body: Record<string, unknown>): Promise<{ status: number; retryAfter: number; data: SlackReply } | null> {
  const response = await fetch(`${api}/${method}`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!response) return null;
  return { status: response.status, retryAfter: Number(response.headers.get('Retry-After')), data: await response.json().catch(() => ({})) as SlackReply };
}

function failure(error: string | undefined): PublishResult {
  if (error && ['invalid_auth', 'account_inactive', 'token_revoked', 'not_authed'].includes(error)) {
    return { kind: 'failed', error: 'Slack no longer accepts this connection. Reconnect the Slack channel.' };
  }
  if (error === 'channel_not_found' || error === 'not_in_channel') {
    return { kind: 'failed', error: 'Superstar cannot post in that Slack channel. For a private channel, add the Superstar app to it (/invite @Superstar), or reconnect.' };
  }
  return { kind: 'failed', error: `Slack rejected the message (${error ?? 'unknown error'}).` };
}

async function uploadImage(token: string, channelId: string, text: string, image: PublishingImage): Promise<PublishResult> {
  const filename = image.type === 'image/png' ? 'image.png' : image.type === 'video/mp4' ? 'video.mp4' : 'image.jpg';
  const ticket = await fetch(`${api}/files.getUploadURLExternal`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ filename, length: String(image.bytes.byteLength) }),
  }).then((r) => r.json() as Promise<SlackReply>).catch(() => null);
  if (!ticket?.ok || !ticket.upload_url || !ticket.file_id) return ticket ? failure(ticket.error) : { kind: 'retry', delayMs: 60_000 };
  const sent = await fetch(ticket.upload_url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120_000), body: image.bytes,
    headers: { 'Content-Type': image.type },
  }).catch(() => null);
  if (!sent?.ok) return { kind: 'failed', error: 'Slack did not accept the file upload.' };
  const done = await call('files.completeUploadExternal', token, { files: [{ id: ticket.file_id, title: filename }], channel_id: channelId, initial_comment: text });
  if (!done) return { kind: 'uncertain', error: 'Slack did not confirm the post. Check the channel before retrying.' };
  if (!done.data.ok) return failure(done.data.error);
  return { kind: 'published', externalId: ticket.file_id, permalink: null };
}

async function send(channel: { id: string; workspaceId: string; externalId: string }, text: string, image?: PublishingImage, threadTs?: string): Promise<PublishResult> {
  const token = await slackToken(channel.id, channel.workspaceId);
  if (!token) return { kind: 'failed', error: 'Reconnect the Slack channel.' };
  const channelId = channel.externalId.split('/').at(-1)!;
  if (image && !threadTs) return uploadImage(token, channelId, text, image);
  const result = await call('chat.postMessage', token, { channel: channelId, text, unfurl_links: true, ...(threadTs ? { thread_ts: threadTs } : {}) });
  if (!result) return { kind: 'uncertain', error: 'Slack did not confirm the post. Check the channel before retrying.' };
  if (result.status === 429) return retryAfter(result.retryAfter);
  if (result.status >= 500) return { kind: 'uncertain', error: 'Slack returned a server error. Check the channel before retrying.' };
  if (!result.data.ok || !result.data.ts) return failure(result.data.error);
  const link = await call('chat.getPermalink', token, { channel: channelId, message_ts: result.data.ts });
  return { kind: 'published', externalId: result.data.ts, permalink: link?.data.ok ? link.data.permalink ?? null : null };
}

export const slack: OAuthProviderAdapter = {
  kind: 'oauth', name: 'Slack', textLimit: 4000, imageCaptionLimit: 4000, acceptsVideo: true, configured: slackConfigured,
  connectionHelp: 'Install the Superstar app in your Slack workspace and pick the channel to post in. Connect again to add another channel.',
  publish: (_workspace, channel, _nonce, content, image) => send(channel, content, image),
  reply: (_workspace, channel, _nonce, content, parentId) => send(channel, content, undefined, /^\d+\.\d+$/.test(parentId) ? parentId : undefined),
};
