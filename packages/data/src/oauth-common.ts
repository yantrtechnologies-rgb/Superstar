import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from './client';
import { assertChannelCapacity, PlanLimitError } from './plans';
import { ProviderConfigurationError } from './provider-contract';
import { openToken, sealToken, vaultConfigured } from './token-vault';
import { canManageTeam, WorkspaceAccessError } from './workspaces';

/** Shared plumbing for networks that connect through OAuth and add one or more channels per sign-in. */
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const binding = (provider: string, workspaceId: string, channelId: string) => `${provider}/${workspaceId}/${channelId}`;

export function appSettings(idKey: string, secretKey: string, callbackPath: string) {
  const { APP_URL } = process.env;
  const clientId = process.env[idKey];
  const clientSecret = process.env[secretKey];
  if (!APP_URL || !clientId || !clientSecret || !vaultConfigured()) return null;
  try {
    const origin = new URL(APP_URL);
    if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) return null;
    return { clientId, clientSecret, callback: new URL(callbackPath, origin).href };
  } catch { return null; }
}

export async function requireManager(tx: Prisma.TransactionClient, userId: string, workspaceId: string) {
  const membership = await tx.membership.findUnique({ where: { workspaceId_userId: { workspaceId, userId } } });
  if (!membership || !canManageTeam(membership.role)) throw new WorkspaceAccessError('You cannot manage this connection.');
}

/** Saves a sign-in attempt and returns the state value to send to the network. */
export async function startState(provider: string, userId: string, slug: string) {
  const workspace = await prisma.workspace.findUnique({ where: { slug } });
  if (!workspace) throw new WorkspaceAccessError('Workspace unavailable.');
  await requireManager(prisma, userId, workspace.id);
  const state = randomBytes(32).toString('base64url');
  await prisma.oAuthState.create({ data: {
    hash: digest(state), provider, userId, workspaceId: workspace.id, expiresAt: new Date(Date.now() + 10 * 60_000),
  } });
  return state;
}

/** Consumes a sign-in attempt (once) and returns its workspace. */
export async function finishState(provider: string, userId: string, state: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) throw new ProviderConfigurationError('Invalid connection request.');
  const where = { hash: digest(state), provider, userId, expiresAt: { gt: new Date() } };
  const grant = await prisma.oAuthState.findFirst({ where, include: { workspace: true } });
  if (!grant || !(await prisma.oAuthState.deleteMany({ where })).count) throw new ProviderConfigurationError('Connection expired.');
  await requireManager(prisma, userId, grant.workspaceId);
  return { workspaceId: grant.workspaceId, slug: grant.workspace.slug };
}

export type Tokens = { access: string; expiresAt: Date; refresh?: string | null; refreshExpiresAt?: Date | null };

/**
 * Adds the accounts/boards/places a sign-in found as channels, each with its own sealed copy of the tokens.
 * When the plan has no room for all of them, as many as fit are added (in the order given); returns how many.
 */
export async function saveChannels(provider: string, userId: string, workspaceId: string, items: { externalId: string; name: string }[], tokens: Tokens) {
  let saved = 0;
  for (const item of items) {
    try {
      await prisma.$transaction(async (tx) => {
        await requireManager(tx, userId, workspaceId);
        await assertChannelCapacity(tx, workspaceId, [{ provider, externalId: item.externalId }]);
        const channel = await tx.channel.upsert({
          where: { workspaceId_provider_externalId: { workspaceId, provider, externalId: item.externalId } },
          create: { workspaceId, provider, externalId: item.externalId, name: item.name.slice(0, 120) },
          update: { name: item.name.slice(0, 120) },
        });
        const base = binding(provider, workspaceId, channel.id);
        const values = {
          accessToken: sealToken(tokens.access, base + '/access'), accessExpiresAt: tokens.expiresAt,
          refreshToken: tokens.refresh ? sealToken(tokens.refresh, base + '/refresh') : null,
          refreshExpiresAt: tokens.refreshExpiresAt ?? null, revokedAt: null,
        };
        await tx.providerCredential.upsert({ where: { channelId: channel.id }, create: { channelId: channel.id, ...values }, update: values });
        await tx.auditEvent.create({ data: { workspaceId, actorId: userId, subjectId: channel.id, action: 'channel.oauth_connected' } });
      });
      saved += 1;
    } catch (error) {
      if (error instanceof PlanLimitError) break;
      throw error;
    }
  }
  return saved;
}

export async function disconnectChannel(provider: string, userId: string, slug: string, channelId: string) {
  await prisma.$transaction(async (tx) => {
    const channel = await tx.channel.findFirst({ where: { id: channelId, provider, workspace: { slug } } });
    if (!channel) throw new WorkspaceAccessError('Connection unavailable.');
    await requireManager(tx, userId, channel.workspaceId);
    await tx.providerCredential.deleteMany({ where: { channelId } });
    await tx.auditEvent.create({ data: { workspaceId: channel.workspaceId, actorId: userId, subjectId: channel.id, action: 'channel.oauth_disconnected' } });
  });
}

/** The network no longer accepts the saved sign-in, so only the person can restore the connection. */
export class AccessEndedError extends ProviderConfigurationError {}

/** True only when the network refuses the saved sign-in itself, never for an outage or a wrong app setting. */
export const accessEnded = (data: Record<string, unknown> | undefined) => data?.error === 'invalid_grant';

/** Marks a channel "Reconnect required", unless another job renewed it or the person reconnected in the meantime. */
export async function endAccess(channelId: string, refreshToken: string) {
  await prisma.providerCredential.updateMany({ where: { channelId, refreshToken }, data: { revokedAt: new Date() } });
}

/** A channel's access token, refreshed through `refresh` when it is about to expire. Null means "reconnect". */
export async function channelAccess(provider: string, channelId: string, workspaceId: string, refresh: (refreshToken: string) => Promise<Tokens | null>) {
  const current = await prisma.providerCredential.findFirst({ where: { channelId, channel: { workspaceId, provider } } });
  if (!current || current.revokedAt) return null;
  const base = binding(provider, workspaceId, channelId);
  if (current.accessExpiresAt > new Date(Date.now() + 60_000)) return openToken(current.accessToken, base + '/access');
  if (!current.refreshToken) return null;
  const sealed = current.refreshToken;
  const renewed = await refresh(openToken(sealed, base + '/refresh')).catch(async (error) => {
    if (error instanceof AccessEndedError) await endAccess(channelId, sealed);
    return null;
  });
  if (!renewed) return null;
  await prisma.providerCredential.update({ where: { channelId }, data: {
    accessToken: sealToken(renewed.access, base + '/access'), accessExpiresAt: renewed.expiresAt, revokedAt: null,
    ...(renewed.refresh ? { refreshToken: sealToken(renewed.refresh, base + '/refresh'), refreshExpiresAt: renewed.refreshExpiresAt ?? null } : {}),
  } });
  return renewed.access;
}

/** POSTs a form to a token endpoint; returns the parsed JSON (or null when the network did not answer). */
export async function tokenRequest(url: string, body: URLSearchParams, headers: Record<string, string> = {}) {
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', ...headers }, body,
  }).catch(() => null);
  if (!response) return null;
  return { status: response.status, ok: response.ok, data: await response.json().catch(() => ({})) as Record<string, unknown> };
}

export function toTokens(data: Record<string, unknown>): Tokens | null {
  if (typeof data.access_token !== 'string' || typeof data.expires_in !== 'number') return null;
  return {
    access: data.access_token, expiresAt: new Date(Date.now() + data.expires_in * 1000),
    refresh: typeof data.refresh_token === 'string' ? data.refresh_token : null,
    refreshExpiresAt: typeof data.refresh_token_expires_in === 'number' ? new Date(Date.now() + data.refresh_token_expires_in * 1000) : null,
  };
}
