import { createHash, randomBytes } from 'node:crypto';
import { prisma } from './client';
import { ProviderConfigurationError } from './provider-contract';
import { canManageTeam, WorkspaceAccessError } from './workspaces';

/**
 * Self-serve Discord: a workspace manager adds the Superstar bot to their own server through Discord's authorization
 * screen (only server admins can). The code Discord returns is exchanged server-side, and the server named in that
 * exchange is recorded for the workspace, so a workspace can only ever post to servers it installed the bot in.
 */
const provider = 'discord';
const api = 'https://discord.com/api/v10';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
// View Channels, Send Messages, Attach Files, Read Message History.
export const discordBotPermissions = String(1024 + 2048 + 32768 + 65536);

function settings() {
  const { APP_URL, DISCORD_CLIENT_ID: clientId, DISCORD_CLIENT_SECRET: clientSecret, DISCORD_BOT_TOKEN: botToken } = process.env;
  if (!APP_URL || !clientId || !clientSecret || !botToken || !/^\d{17,20}$/.test(clientId)) return null;
  try {
    const origin = new URL(APP_URL);
    if (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname))) return null;
    return { clientId, clientSecret, botToken, callback: new URL('/api/connect/discord', origin).href };
  } catch { return null; }
}

export function discordInstallConfigured() { return Boolean(settings()); }

async function managedWorkspace(userId: string, slug: string) {
  const membership = await prisma.membership.findFirst({ where: { userId, workspace: { slug } }, select: { role: true, workspace: { select: { id: true, slug: true } } } });
  if (!membership || !canManageTeam(membership.role)) throw new WorkspaceAccessError('You cannot manage channels in this workspace.');
  return membership.workspace;
}

export async function beginDiscordInstall(userId: string, slug: string) {
  const workspace = await managedWorkspace(userId, slug);
  const config = settings();
  if (!config) throw new ProviderConfigurationError('Discord requires operator configuration.');
  const state = randomBytes(32).toString('base64url');
  await prisma.oAuthState.create({ data: {
    hash: digest(state), provider, userId, workspaceId: workspace.id, expiresAt: new Date(Date.now() + 10 * 60_000),
  } });
  const url = new URL('https://discord.com/oauth2/authorize');
  url.search = new URLSearchParams({
    // "identify" alongside "bot" makes Discord return an authorization code, whose exchange names the chosen server.
    client_id: config.clientId, scope: 'identify bot', permissions: discordBotPermissions, integration_type: '0',
    response_type: 'code', redirect_uri: config.callback, state,
  }).toString();
  return url.href;
}

export type DiscordInstallResult = { slug: string; reason: 'discord-installed' | 'discord-canceled' | 'discord-unavailable' };

export async function completeDiscordInstall(userId: string, state: string, code?: string): Promise<DiscordInstallResult> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(state)) throw new ProviderConfigurationError('Invalid Discord connection request.');
  const where = { hash: digest(state), provider, userId, expiresAt: { gt: new Date() } };
  const grant = await prisma.oAuthState.findFirst({ where, include: { workspace: { select: { slug: true } } } });
  if (!grant || !(await prisma.oAuthState.deleteMany({ where })).count) throw new ProviderConfigurationError('Discord connection expired.');
  const workspace = await managedWorkspace(userId, grant.workspace.slug);
  if (!code) return { slug: workspace.slug, reason: 'discord-canceled' };
  const config = settings();
  if (!config) return { slug: workspace.slug, reason: 'discord-unavailable' };
  const response = await fetch(`${api}/oauth2/token`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: config.clientId, client_secret: config.clientSecret, grant_type: 'authorization_code', code, redirect_uri: config.callback,
    }),
  }).catch(() => null);
  const body = await response?.json().catch(() => ({})) as { guild?: { id?: string; name?: string }; error?: string } | undefined;
  const guild = body?.guild;
  if (!response?.ok || !guild?.id || !/^\d{17,20}$/.test(guild.id)) {
    console.error(JSON.stringify({ event: 'discord.install_failed', status: response?.status, error: body?.error }));
    return { slug: workspace.slug, reason: 'discord-unavailable' };
  }
  const name = (guild.name || 'Discord server').slice(0, 100);
  await prisma.discordGuildGrant.upsert({
    where: { workspaceId_guildId: { workspaceId: workspace.id, guildId: guild.id } },
    create: { workspaceId: workspace.id, guildId: guild.id, name },
    update: { name },
  });
  await prisma.auditEvent.create({ data: { workspaceId: workspace.id, actorId: userId, action: 'discord.installed' } });
  return { slug: workspace.slug, reason: 'discord-installed' };
}

export type DiscordChannelChoice = { id: string; name: string; server: string };

/** Text channels in the servers this workspace installed the bot in, minus those already connected. */
export async function listDiscordChannelChoices(userId: string, slug: string): Promise<{ servers: number; channels: DiscordChannelChoice[] }> {
  const workspace = await managedWorkspace(userId, slug);
  const [grants, connected] = await Promise.all([
    prisma.discordGuildGrant.findMany({ where: { workspaceId: workspace.id }, orderBy: { createdAt: 'asc' } }),
    prisma.channel.findMany({ where: { workspaceId: workspace.id, provider }, select: { externalId: true } }),
  ]);
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!grants.length || !token) return { servers: grants.length, channels: [] };
  const taken = new Set(connected.map((channel) => channel.externalId));
  const lists = await Promise.all(grants.map(async (grant) => {
    const response = await fetch(`${api}/guilds/${grant.guildId}/channels`, {
      headers: { Authorization: `Bot ${token}` }, redirect: 'error', signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!response?.ok) return [];
    const channels = await response.json().catch(() => []) as { id?: string; name?: string; type?: number; position?: number }[];
    return channels
      .filter((channel) => (channel.type === 0 || channel.type === 5) && channel.id && channel.name && !taken.has(channel.id))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((channel) => ({ id: channel.id!, name: channel.name!, server: grant.name }));
  }));
  return { servers: grants.length, channels: lists.flat().slice(0, 200) };
}
