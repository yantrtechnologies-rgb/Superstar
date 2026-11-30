import { prisma } from './client';
import { botToken, ProviderConfigurationError, retryAfter, type BotProviderAdapter, type PublishingImage, type PublishResult } from './provider-contract';

const api = 'https://discord.com/api/v10';

function token() {
  const value = process.env.DISCORD_BOT_TOKEN;
  if (!value) throw new ProviderConfigurationError('Discord requires operator configuration.');
  return value;
}

/** The operator's static allowlist (DISCORD_WORKSPACE_CHANNELS), used before self-serve installs existed. */
function staticallyAllowed(workspace: string, channelId: string) {
  if (!process.env.DISCORD_WORKSPACE_CHANNELS) return false;
  try {
    botToken(discord, workspace, channelId);
    return true;
  } catch {
    return false;
  }
}

/** A workspace may post to a channel when it installed the bot in that channel's server, or the operator allowed it. */
async function allowed(workspace: { slug?: string; id?: string }, guildId: string, channelId: string) {
  const grant = await prisma.discordGuildGrant.findFirst({
    where: { guildId, ...(workspace.id ? { workspaceId: workspace.id } : { workspace: { slug: workspace.slug! } }) },
    select: { guildId: true, workspace: { select: { slug: true } } },
  });
  if (grant) return true;
  const slug = workspace.slug ?? (workspace.id ? (await prisma.workspace.findUnique({ where: { id: workspace.id }, select: { slug: true } }))?.slug : undefined);
  return Boolean(slug && staticallyAllowed(slug, channelId));
}

export const discord: BotProviderAdapter = {
  kind: 'bot',
  name: 'Discord',
  tokenEnv: 'DISCORD_BOT_TOKEN',
  grantsEnv: 'DISCORD_WORKSPACE_CHANNELS',
  destinationLabel: 'Server text channel ID',
  destinationPattern: /^\d{17,20}$/,
  textLimit: 2000,
  imageCaptionLimit: 2000,
  connectionHelp: 'Add the Superstar bot to your Discord server, then choose the text channel to post in.',
  discover: discoverDiscordChannel,
  publish: (_workspace, channel, nonce, content, image) => sendDiscord(channel, nonce, content, image),
  reply: (_workspace, channel, nonce, content, parentId) => sendDiscord(channel, nonce, content, undefined, parentId),
};

async function discoverDiscordChannel(workspace: string, channelId: string) {
  const response = await fetch(`${api}/channels/${channelId}`, {
    headers: { Authorization: `Bot ${token()}` },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!response?.ok) throw new ProviderConfigurationError('The Superstar bot cannot see that channel. Add the bot to its server first, and check the channel lets the bot view it.');
  const channel = await response.json() as { guild_id?: string; name?: string; type?: number };
  if (!channel.guild_id || !channel.name || (channel.type !== 0 && channel.type !== 5) || !/^\d{17,20}$/.test(channel.guild_id)) {
    throw new ProviderConfigurationError('Choose a server text channel.');
  }
  if (!(await allowed({ slug: workspace }, channel.guild_id, channelId))) {
    throw new ProviderConfigurationError('Add the Superstar bot to this Discord server from this workspace first (the "Add Superstar to your Discord server" button).');
  }
  return { name: channel.name, guildId: channel.guild_id };
}
async function sendDiscord(
  channel: { workspaceId: string; externalId: string; guildId: string | null },
  nonce: string,
  content: string,
  image?: PublishingImage,
  parentId?: string,
): Promise<PublishResult> {
  if (!channel.guildId) return { kind: 'failed', error: 'Reconnect the Discord channel.' };
  let headers;
  try {
    if (!(await allowed({ id: channel.workspaceId }, channel.guildId, channel.externalId))) {
      return { kind: 'failed', error: 'This workspace no longer has the Superstar bot installed in that Discord server.' };
    }
    headers = { Authorization: `Bot ${token()}` };
  } catch (error) {
    if (error instanceof ProviderConfigurationError) return { kind: 'failed', error: error.message };
    throw error;
  }

  try {
    if (parentId && !/^\d{17,20}$/.test(parentId)) return { kind: 'failed', error: 'The parent Discord message is unavailable.' };
    const payload = JSON.stringify({
      content, nonce, enforce_nonce: true, allowed_mentions: { parse: [], replied_user: false },
      ...(parentId ? { message_reference: { message_id: parentId, fail_if_not_exists: true } } : {}),
    });
    let body: string | FormData = payload;
    if (image) {
      const form = new FormData();
      form.set('payload_json', payload);
      form.set('files[0]', new Blob([image.bytes], { type: image.type }), image.type === 'image/png' ? 'image.png' : 'image.jpg');
      body = form;
    }
    const response = await fetch(`${api}/channels/${channel.externalId}/messages`, {
      method: 'POST',
      redirect: 'error',
      headers: image ? headers : { ...headers, 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    if (response.status === 429) {
      const { retry_after } = await response.json() as { retry_after?: number };
      return retryAfter(retry_after);
    }
    if (response.status >= 500) {
      return { kind: 'uncertain', error: 'Discord returned a server error. Check the channel before retrying.' };
    }
    if (!response.ok) {
      return { kind: 'failed', error: `Discord rejected the message (HTTP ${response.status}). Check bot permissions.` };
    }
    const { id } = await response.json() as { id?: string };
    if (!id || !/^\d{17,20}$/.test(id)) {
      return { kind: 'uncertain', error: 'Discord returned no usable message ID. Check the channel before retrying.' };
    }
    return { kind: 'published', externalId: id, permalink: `https://discord.com/channels/${channel.guildId}/${channel.externalId}/${id}` };
  } catch {
    return { kind: 'uncertain', error: 'The Discord result could not be confirmed. Check the channel before retrying.' };
  }
}
