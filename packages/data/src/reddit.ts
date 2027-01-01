import { AccessEndedError, accessEnded, appSettings, channelAccess, disconnectChannel, finishState, saveChannels, startState, tokenRequest, toTokens } from './oauth-common';
import { type OAuthProviderAdapter, ProviderConfigurationError, retryAfter } from './provider-contract';

/**
 * Reddit: the person's own profile and every subreddit they moderate become channels (posting to communities you
 * don't run is how accounts get banned for spam). Posts are text posts: the first line is the title.
 */
const provider = 'reddit';
const userAgent = 'web:in.xolnet.superstar:1.0 (by /u/superstar_xolnet)';
const settings = () => appSettings('REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET', '/api/connect/reddit');

export function redditConfigured() { return Boolean(settings()); }

function basic() {
  const config = settings();
  if (!config) throw new ProviderConfigurationError('Reddit requires operator configuration.');
  return { config, authorization: 'Basic ' + Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64') };
}

export async function beginRedditConnection(userId: string, slug: string) {
  const { config } = basic();
  const state = await startState(provider, userId, slug);
  const url = new URL('https://www.reddit.com/api/v1/authorize');
  url.search = new URLSearchParams({
    client_id: config.clientId, response_type: 'code', state, redirect_uri: config.callback, duration: 'permanent',
    scope: 'identity submit mysubreddits',
  }).toString();
  return url.href;
}

async function get<T>(path: string, access: string) {
  return fetch(`https://oauth.reddit.com${path}`, {
    headers: { Authorization: `Bearer ${access}`, 'User-Agent': userAgent }, redirect: 'error', signal: AbortSignal.timeout(10_000),
  }).then((r) => r.json() as Promise<T>).catch(() => null);
}

export async function completeRedditConnection(userId: string, state: string, code?: string) {
  const { workspaceId, slug } = await finishState(provider, userId, state);
  if (!code) return { slug, reason: 'oauth-canceled' as const };
  const { config, authorization } = basic();
  const reply = await tokenRequest('https://www.reddit.com/api/v1/access_token',
    new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: config.callback }), { Authorization: authorization, 'User-Agent': userAgent });
  const tokens = reply?.ok ? toTokens(reply.data) : null;
  if (!tokens) {
    console.error(JSON.stringify({ event: 'reddit.token_failed', status: reply?.status, error: reply?.data.error }));
    return { slug, reason: 'reddit-unavailable' as const };
  }
  const [me, moderated] = await Promise.all([
    get<{ name?: string }>('/api/v1/me', tokens.access),
    get<{ data?: { children?: { data?: { display_name?: string; display_name_prefixed?: string } }[] } }>('/subreddits/mine/moderator?limit=100', tokens.access),
  ]);
  if (!me?.name) return { slug, reason: 'reddit-unavailable' as const };
  const items = [{ externalId: `u_${me.name}`, name: `u/${me.name} (profile)` }];
  for (const child of moderated?.data?.children ?? []) {
    const name = child.data?.display_name;
    if (name && /^[A-Za-z0-9_]{2,21}$/.test(name) && !name.startsWith('u_')) items.push({ externalId: name, name: `r/${name} · u/${me.name}` });
  }
  const saved = await saveChannels(provider, userId, workspaceId, items, tokens);
  return { slug, reason: saved === items.length ? 'saved' as const : saved ? 'plan-partial' as const : 'plan-limit' as const };
}

export const disconnectReddit = (userId: string, slug: string, channelId: string) => disconnectChannel(provider, userId, slug, channelId);

async function refresh(refreshToken: string) {
  const { authorization } = basic();
  const reply = await tokenRequest('https://www.reddit.com/api/v1/access_token',
    new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }), { Authorization: authorization, 'User-Agent': userAgent });
  if (accessEnded(reply?.data)) throw new AccessEndedError('Reconnect the Reddit account.');
  const tokens = reply?.ok ? toTokens(reply.data) : null;
  // Reddit keeps the same refresh token; carry it forward.
  return tokens ? { ...tokens, refresh: tokens.refresh ?? refreshToken } : null;
}

type Submitted = { json?: { errors?: [string, string, string?][]; data?: { id?: string; name?: string; url?: string } } };

async function submit(access: string, body: URLSearchParams) {
  const response = await fetch('https://oauth.reddit.com/api/submit', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000), body,
    headers: { Authorization: `Bearer ${access}`, 'User-Agent': userAgent, 'Content-Type': 'application/x-www-form-urlencoded' },
  }).catch(() => null);
  return response ? { status: response.status, retryAfter: Number(response.headers.get('Retry-After')), data: await response.json().catch(() => ({})) as Submitted } : null;
}

export const reddit: OAuthProviderAdapter = {
  kind: 'oauth', name: 'Reddit', textLimit: 40_000, imageCaptionLimit: null, configured: redditConfigured,
  connectionHelp: 'Sign in with Reddit. Your profile and the subreddits you moderate are added as channels. The first line of a post is its title; text posts only.',
  async publish(_workspace, channel, _nonce, content) {
    const access = await channelAccess(provider, channel.id, channel.workspaceId, refresh);
    if (!access) return { kind: 'failed', error: 'Reconnect the Reddit account.' };
    const [first = '', ...rest] = content.split('\n');
    const title = first.trim().slice(0, 300);
    if (!title) return { kind: 'failed', error: 'Reddit needs a title: put it on the first line.' };
    const body = rest.join('\n').trim();
    const link = !body && /^https?:\/\/\S+$/.test(title) ? title : undefined;
    const result = await submit(access, new URLSearchParams({
      api_type: 'json', sr: channel.externalId, title: link ? title.slice(0, 300) : title,
      ...(link ? { kind: 'link', url: link } : { kind: 'self', text: body }), resubmit: 'true',
    }));
    if (!result) return { kind: 'uncertain', error: 'Reddit did not confirm the post. Check the subreddit before retrying.' };
    if (result.status === 429) return retryAfter(result.retryAfter || 60);
    if (result.status === 401 || result.status === 403) return { kind: 'failed', error: 'Reddit refused this post. Reconnect, and check you can post in that subreddit.' };
    const error = result.data.json?.errors?.[0];
    if (error) {
      if (error[0] === 'RATELIMIT') return retryAfter(600);
      return { kind: 'failed', error: `Reddit rejected the post: ${error[1] ?? error[0]}`.slice(0, 300) };
    }
    const data = result.data.json?.data;
    if (!data?.id && !data?.name) return { kind: 'uncertain', error: 'Reddit returned no post ID. Check the subreddit before retrying.' };
    return { kind: 'published', externalId: (data.name ?? data.id)!, permalink: data.url ?? null };
  },
};
