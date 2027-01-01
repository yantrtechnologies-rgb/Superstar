import { AccessEndedError, accessEnded, appSettings, channelAccess, disconnectChannel, finishState, saveChannels, startState, tokenRequest, toTokens } from './oauth-common';
import { type OAuthProviderAdapter, ProviderConfigurationError, retryAfter } from './provider-contract';

/** Pinterest API v5: each board the person picks becomes a Superstar channel; posts are image Pins. */
const provider = 'pinterest';
const api = 'https://api.pinterest.com/v5';
const settings = () => appSettings('PINTEREST_APP_ID', 'PINTEREST_APP_SECRET', '/api/connect/pinterest');

export function pinterestConfigured() { return Boolean(settings()); }

function basic() {
  const config = settings();
  if (!config) throw new ProviderConfigurationError('Pinterest requires operator configuration.');
  return { config, authorization: 'Basic ' + Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64') };
}

export async function beginPinterestConnection(userId: string, slug: string) {
  const { config } = basic();
  const state = await startState(provider, userId, slug);
  const url = new URL('https://www.pinterest.com/oauth/');
  url.search = new URLSearchParams({
    client_id: config.clientId, redirect_uri: config.callback, response_type: 'code', state,
    scope: 'boards:read,pins:read,pins:write,user_accounts:read',
  }).toString();
  return url.href;
}

export async function completePinterestConnection(userId: string, state: string, code?: string) {
  const { workspaceId, slug } = await finishState(provider, userId, state);
  if (!code) return { slug, reason: 'oauth-canceled' as const };
  const { config, authorization } = basic();
  const reply = await tokenRequest(`${api}/oauth/token`, new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: config.callback }), { Authorization: authorization });
  const tokens = reply?.ok ? toTokens(reply.data) : null;
  if (!tokens) {
    console.error(JSON.stringify({ event: 'pinterest.token_failed', status: reply?.status, error: reply?.data.message ?? reply?.data.error }));
    return { slug, reason: 'pinterest-unavailable' as const };
  }
  const headers = { Authorization: `Bearer ${tokens.access}` };
  const [account, boards] = await Promise.all([
    fetch(`${api}/user_account`, { headers, redirect: 'error', signal: AbortSignal.timeout(10_000) }).then((r) => r.json() as Promise<{ username?: string }>).catch(() => null),
    fetch(`${api}/boards?page_size=100`, { headers, redirect: 'error', signal: AbortSignal.timeout(10_000) })
      .then((r) => r.json() as Promise<{ items?: { id?: string; name?: string }[] }>).catch(() => null),
  ]);
  const items = (boards?.items ?? []).filter((board) => board.id && /^\d+$/.test(board.id) && board.name)
    .map((board) => ({ externalId: board.id!, name: `${board.name} · ${account?.username ?? 'Pinterest'}` }));
  if (!items.length) return { slug, reason: 'pinterest-no-boards' as const };
  const saved = await saveChannels(provider, userId, workspaceId, items, tokens);
  return { slug, reason: saved === items.length ? 'saved' as const : saved ? 'plan-partial' as const : 'plan-limit' as const };
}

export const disconnectPinterest = (userId: string, slug: string, channelId: string) => disconnectChannel(provider, userId, slug, channelId);

async function refresh(refreshToken: string) {
  const { authorization } = basic();
  const reply = await tokenRequest(`${api}/oauth/token`, new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }), { Authorization: authorization });
  if (accessEnded(reply?.data)) throw new AccessEndedError('Reconnect the Pinterest account.');
  return reply?.ok ? toTokens(reply.data) : null;
}

export const pinterest: OAuthProviderAdapter = {
  kind: 'oauth', name: 'Pinterest board', textLimit: 500, imageCaptionLimit: 500, requiresImage: true, configured: pinterestConfigured,
  connectionHelp: 'Sign in with Pinterest; every board on the account is added as a channel. Pins need an image. The first line becomes the Pin title.',
  async publish(_workspace, channel, _nonce, content, image) {
    if (!image || !image.type.startsWith('image/') || !image.bytes.byteLength) return { kind: 'failed', error: 'Pinterest requires an image.' };
    const access = await channelAccess(provider, channel.id, channel.workspaceId, refresh);
    if (!access) return { kind: 'failed', error: 'Reconnect the Pinterest account.' };
    const [first = '', ...rest] = content.split('\n');
    const link = content.match(/https?:\/\/\S+/)?.[0];
    const response = await fetch(`${api}/pins`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        board_id: channel.externalId, title: first.slice(0, 100), description: (rest.join('\n').trim() || first).slice(0, 500),
        ...(link ? { link: link.slice(0, 2048) } : {}),
        media_source: { source_type: 'image_base64', content_type: image.type, data: Buffer.from(image.bytes).toString('base64') },
      }),
    }).catch(() => null);
    if (!response) return { kind: 'uncertain', error: 'Pinterest did not confirm the Pin. Check the board before retrying.' };
    if (response.status === 429) return retryAfter(Number(response.headers.get('Retry-After')));
    const body = await response.json().catch(() => ({})) as { id?: string; message?: string };
    if (response.status === 401) return { kind: 'failed', error: 'Pinterest no longer accepts this connection. Reconnect it.' };
    if (!response.ok || !body.id) return { kind: 'failed', error: `Pinterest rejected the Pin (${body.message ?? `HTTP ${response.status}`}).` };
    return { kind: 'published', externalId: body.id, permalink: `https://www.pinterest.com/pin/${body.id}/` };
  },
};
