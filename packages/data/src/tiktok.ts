import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './client';
import { assertChannelCapacity } from './plans';
import { type OAuthProviderAdapter, ProviderConfigurationError, retryAfter } from './provider-contract';
import { openToken, sealToken, vaultConfigured } from './token-vault';
import { canManageTeam, WorkspaceAccessError } from './workspaces';

/**
 * TikTok through Login Kit and the Content Posting API (Direct Post, file upload). Until TikTok audits the app,
 * every post is private to the account ("SELF_ONLY"); set TIKTOK_PRIVACY_LEVEL=PUBLIC_TO_EVERYONE after approval.
 */
const provider = 'tiktok';
const api = 'https://open.tiktokapis.com/v2';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const binding = (workspaceId: string, channelId: string) => `${provider}/${workspaceId}/${channelId}`;

function settings() {
  const { APP_URL, TIKTOK_CLIENT_KEY: clientKey, TIKTOK_CLIENT_SECRET: clientSecret } = process.env;
  if (!APP_URL || !clientKey || !clientSecret || !vaultConfigured()) return null;
  try {
    const origin = new URL(APP_URL);
    if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) return null;
    return { clientKey, clientSecret, callback: new URL('/api/connect/tiktok', origin).href };
  } catch { return null; }
}

export function tiktokConfigured() { return Boolean(settings()); }

async function manager(tx: Prisma.TransactionClient, userId: string, workspaceId: string) {
  const membership = await tx.membership.findUnique({ where: { workspaceId_userId: { workspaceId, userId } } });
  if (!membership || !canManageTeam(membership.role)) throw new WorkspaceAccessError('You cannot manage this connection.');
}

type TokenReply = { access_token?: string; expires_in?: number; refresh_token?: string; refresh_expires_in?: number; open_id?: string; error?: string; error_description?: string };

async function token(body: URLSearchParams) {
  const response = await fetch(`${api}/oauth/token/`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Cache-Control': 'no-cache' }, body,
  }).catch(() => null);
  const value = await response?.json().catch(() => ({})) as TokenReply | undefined;
  if (!response?.ok || !value?.access_token || !value.open_id || typeof value.expires_in !== 'number') {
    console.error(JSON.stringify({ event: 'tiktok.token_failed', status: response?.status, error: value?.error, description: value?.error_description }));
    throw new ProviderConfigurationError('TikTok did not authorize this connection.');
  }
  return {
    access: value.access_token, openId: value.open_id, expiresAt: new Date(Date.now() + value.expires_in * 1000),
    refresh: value.refresh_token, refreshExpiresAt: value.refresh_expires_in ? new Date(Date.now() + value.refresh_expires_in * 1000) : null,
  };
}

export async function beginTikTokConnection(userId: string, slug: string) {
  const workspace = await prisma.workspace.findUnique({ where: { slug } });
  if (!workspace) throw new WorkspaceAccessError('Workspace unavailable.');
  await manager(prisma, userId, workspace.id);
  const config = settings();
  if (!config) throw new ProviderConfigurationError('TikTok requires operator configuration.');
  const state = randomBytes(32).toString('base64url');
  await prisma.oAuthState.create({ data: {
    hash: digest(state), provider, userId, workspaceId: workspace.id, expiresAt: new Date(Date.now() + 10 * 60_000),
  } });
  const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
  url.search = new URLSearchParams({
    client_key: config.clientKey, scope: 'user.info.basic,video.publish', response_type: 'code', redirect_uri: config.callback, state,
  }).toString();
  return url.href;
}

export async function completeTikTokConnection(userId: string, state: string, code?: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) throw new ProviderConfigurationError('Invalid TikTok connection request.');
  const where = { hash: digest(state), provider, userId, expiresAt: { gt: new Date() } };
  const grant = await prisma.oAuthState.findFirst({ where, include: { workspace: true } });
  if (!grant || !(await prisma.oAuthState.deleteMany({ where })).count) throw new ProviderConfigurationError('TikTok connection expired.');
  await manager(prisma, userId, grant.workspaceId);
  const slug = grant.workspace.slug;
  if (!code) return { slug, reason: 'oauth-canceled' as const };
  const config = settings();
  if (!config) return { slug, reason: 'tiktok-unavailable' as const };
  let tokens: Awaited<ReturnType<typeof token>>;
  try {
    tokens = await token(new URLSearchParams({
      client_key: config.clientKey, client_secret: config.clientSecret, code, grant_type: 'authorization_code', redirect_uri: config.callback,
    }));
  } catch (error) {
    if (error instanceof ProviderConfigurationError) return { slug, reason: 'tiktok-unavailable' as const };
    throw error;
  }
  const profile = await fetch(`${api}/user/info/?fields=open_id,display_name`, {
    headers: { Authorization: `Bearer ${tokens.access}` }, redirect: 'error', signal: AbortSignal.timeout(10_000),
  }).then((r) => r.json() as Promise<{ data?: { user?: { display_name?: string } } }>).catch(() => null);
  const name = (profile?.data?.user?.display_name || 'TikTok account').slice(0, 120);
  await prisma.$transaction(async (tx) => {
    await manager(tx, userId, grant.workspaceId);
    await assertChannelCapacity(tx, grant.workspaceId, [{ provider, externalId: tokens.openId }]);
    const channel = await tx.channel.upsert({
      where: { workspaceId_provider_externalId: { workspaceId: grant.workspaceId, provider, externalId: tokens.openId } },
      create: { workspaceId: grant.workspaceId, provider, externalId: tokens.openId, name },
      update: { name },
    });
    const base = binding(grant.workspaceId, channel.id);
    const values = {
      accessToken: sealToken(tokens.access, base + '/access'), accessExpiresAt: tokens.expiresAt,
      refreshToken: tokens.refresh ? sealToken(tokens.refresh, base + '/refresh') : null,
      refreshExpiresAt: tokens.refreshExpiresAt, revokedAt: null,
    };
    await tx.providerCredential.upsert({ where: { channelId: channel.id }, create: { channelId: channel.id, ...values }, update: values });
    await tx.auditEvent.create({ data: { workspaceId: grant.workspaceId, actorId: userId, subjectId: channel.id, action: 'channel.oauth_connected' } });
  });
  return { slug, reason: 'saved' as const };
}

export async function disconnectTikTok(userId: string, slug: string, channelId: string) {
  await prisma.$transaction(async (tx) => {
    const channel = await tx.channel.findFirst({ where: { id: channelId, provider, workspace: { slug } } });
    if (!channel) throw new WorkspaceAccessError('Connection unavailable.');
    await manager(tx, userId, channel.workspaceId);
    await tx.providerCredential.deleteMany({ where: { channelId } });
    await tx.auditEvent.create({ data: { workspaceId: channel.workspaceId, actorId: userId, subjectId: channel.id, action: 'channel.oauth_disconnected' } });
  });
}

async function tiktokAccess(channelId: string, workspaceId: string) {
  const current = await prisma.providerCredential.findFirst({ where: { channelId, channel: { workspaceId, provider } } });
  if (!current || current.revokedAt) return null;
  const base = binding(workspaceId, channelId);
  if (current.accessExpiresAt > new Date(Date.now() + 60_000)) return openToken(current.accessToken, base + '/access');
  const config = settings();
  if (!current.refreshToken || !config) return null;
  const refreshed = await token(new URLSearchParams({
    client_key: config.clientKey, client_secret: config.clientSecret, grant_type: 'refresh_token',
    refresh_token: openToken(current.refreshToken, base + '/refresh'),
  })).catch(() => null);
  if (!refreshed) return null;
  await prisma.providerCredential.update({ where: { channelId }, data: {
    accessToken: sealToken(refreshed.access, base + '/access'), accessExpiresAt: refreshed.expiresAt,
    ...(refreshed.refresh ? { refreshToken: sealToken(refreshed.refresh, base + '/refresh'), refreshExpiresAt: refreshed.refreshExpiresAt } : {}),
  } });
  return refreshed.access;
}

type Reply = { data?: { publish_id?: string; upload_url?: string; privacy_level_options?: string[] }; error?: { code?: string; message?: string } };

async function post(path: string, access: string, body: unknown) {
  const response = await fetch(`${api}${path}`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json; charset=UTF-8' }, body: JSON.stringify(body),
  }).catch(() => null);
  return response ? { status: response.status, data: await response.json().catch(() => ({})) as Reply } : null;
}

export const tiktok: OAuthProviderAdapter = {
  kind: 'oauth', name: 'TikTok', textLimit: 2200, imageCaptionLimit: 2200,
  requiresVideo: true, acceptsVideo: true, configured: tiktokConfigured,
  connectionHelp: 'Sign in with TikTok to post MP4 videos to your account. Until TikTok approves Superstar, videos are posted as private (only you can see them).',
  async publish(_workspace, channel, _nonce, content, media) {
    if (!media || media.type !== 'video/mp4' || !media.bytes.byteLength) return { kind: 'failed', error: 'TikTok requires an MP4 video.' };
    const access = await tiktokAccess(channel.id, channel.workspaceId);
    if (!access) return { kind: 'failed', error: 'Reconnect the TikTok account.' };
    const creator = await post('/post/publish/creator_info/query/', access, {});
    if (!creator) return { kind: 'retry', delayMs: 60_000 };
    if (creator.data.error?.code && creator.data.error.code !== 'ok') {
      if (creator.data.error.code === 'spam_risk_too_many_posts') return { kind: 'failed', error: 'TikTok says this account has reached its daily posting limit.' };
      return { kind: 'failed', error: `TikTok refused posting for this account (${creator.data.error.code}). Reconnect it.` };
    }
    const wanted = process.env.TIKTOK_PRIVACY_LEVEL || 'SELF_ONLY';
    const options = creator.data.data?.privacy_level_options ?? [];
    const privacy = options.includes(wanted) ? wanted : options.includes('SELF_ONLY') ? 'SELF_ONLY' : options[0] ?? 'SELF_ONLY';
    const size = media.bytes.byteLength;
    const init = await post('/post/publish/video/init/', access, {
      post_info: { title: content.slice(0, 2200), privacy_level: privacy, disable_comment: false, disable_duet: false, disable_stitch: false },
      source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: size, total_chunk_count: 1 },
    });
    if (!init) return { kind: 'uncertain', error: 'TikTok did not confirm the upload start. Check the account before retrying.' };
    if (init.status === 429) return retryAfter(60);
    const uploadUrl = init.data.data?.upload_url;
    const publishId = init.data.data?.publish_id;
    if (!uploadUrl || !publishId) {
      console.error(JSON.stringify({ event: 'tiktok.init_failed', status: init.status, code: init.data.error?.code, message: init.data.error?.message }));
      return { kind: 'failed', error: `TikTok rejected the video (${init.data.error?.code ?? `HTTP ${init.status}`}).` };
    }
    const uploaded = await fetch(uploadUrl, {
      method: 'PUT', body: media.bytes, redirect: 'error', signal: AbortSignal.timeout(180_000),
      headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(size), 'Content-Range': `bytes 0-${size - 1}/${size}` },
    }).catch(() => null);
    if (!uploaded) return { kind: 'uncertain', error: 'TikTok did not confirm the upload. Check the account before retrying.' };
    if (!uploaded.ok) return { kind: 'failed', error: `TikTok did not accept the video file (HTTP ${uploaded.status}).` };
    // TikTok processes the video after upload; the post appears on the account within a few minutes.
    return { kind: 'published', externalId: publishId.slice(0, 255), permalink: null };
  },
};
