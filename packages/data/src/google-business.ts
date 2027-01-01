import { AccessEndedError, accessEnded, appSettings, channelAccess, disconnectChannel, finishState, saveChannels, startState, tokenRequest, toTokens } from './oauth-common';
import { type OAuthProviderAdapter, ProviderConfigurationError, retryAfter } from './provider-contract';

/**
 * Google Business Profile: every business location the Google account manages becomes a channel, and posts are
 * "What's new" updates shown on Google Search and Maps. Uses its own Google OAuth client (GOOGLE_BUSINESS_*), or the
 * YouTube one when those are unset. Google must approve the project for the Business Profile APIs first.
 */
const provider = 'google-business';
const settings = () => appSettings(
  process.env.GOOGLE_BUSINESS_CLIENT_ID ? 'GOOGLE_BUSINESS_CLIENT_ID' : 'YOUTUBE_CLIENT_ID',
  process.env.GOOGLE_BUSINESS_CLIENT_SECRET ? 'GOOGLE_BUSINESS_CLIENT_SECRET' : 'YOUTUBE_CLIENT_SECRET',
  '/api/connect/google-business',
);

/** Shown only once the operator says Google approved API access (GOOGLE_BUSINESS_ENABLED=true). */
export function googleBusinessConfigured() { return process.env.GOOGLE_BUSINESS_ENABLED === 'true' && Boolean(settings()); }

function config() {
  const value = settings();
  if (!value) throw new ProviderConfigurationError('Google Business Profile requires operator configuration.');
  return value;
}

export async function beginGoogleBusinessConnection(userId: string, slug: string) {
  const app = config();
  const state = await startState(provider, userId, slug);
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: app.clientId, redirect_uri: app.callback, response_type: 'code', state,
    scope: 'https://www.googleapis.com/auth/business.manage', access_type: 'offline', prompt: 'select_account consent',
  }).toString();
  return url.href;
}

async function get<T>(url: string, access: string) {
  return fetch(url, { headers: { Authorization: `Bearer ${access}` }, redirect: 'error', signal: AbortSignal.timeout(15_000) })
    .then(async (r) => ({ ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) as T })).catch(() => null);
}

export async function completeGoogleBusinessConnection(userId: string, state: string, code?: string) {
  const { workspaceId, slug } = await finishState(provider, userId, state);
  if (!code) return { slug, reason: 'oauth-canceled' as const };
  const app = config();
  const reply = await tokenRequest('https://oauth2.googleapis.com/token', new URLSearchParams({
    client_id: app.clientId, client_secret: app.clientSecret, code, grant_type: 'authorization_code', redirect_uri: app.callback,
  }));
  const tokens = reply?.ok ? toTokens(reply.data) : null;
  if (!tokens) {
    console.error(JSON.stringify({ event: 'google_business.token_failed', status: reply?.status, error: reply?.data.error }));
    return { slug, reason: 'google-business-unavailable' as const };
  }
  const accounts = await get<{ accounts?: { name?: string; accountName?: string }[]; error?: { message?: string } }>(
    'https://mybusinessaccountmanagement.googleapis.com/v1/accounts', tokens.access);
  if (!accounts?.ok) {
    console.error(JSON.stringify({ event: 'google_business.accounts_failed', status: accounts?.status, message: accounts?.data.error?.message }));
    return { slug, reason: 'google-business-unavailable' as const };
  }
  const items: { externalId: string; name: string }[] = [];
  for (const account of accounts.data.accounts ?? []) {
    if (!account.name?.startsWith('accounts/')) continue;
    const locations = await get<{ locations?: { name?: string; title?: string }[] }>(
      `https://mybusinessbusinessinformation.googleapis.com/v1/${account.name}/locations?readMask=name,title&pageSize=100`, tokens.access);
    for (const location of locations?.data.locations ?? []) {
      if (location.name?.startsWith('locations/') && location.title) {
        items.push({ externalId: `${account.name}/${location.name}`, name: location.title });
      }
    }
  }
  if (!items.length) return { slug, reason: 'google-business-none' as const };
  const saved = await saveChannels(provider, userId, workspaceId, items, tokens);
  return { slug, reason: saved === items.length ? 'saved' as const : saved ? 'plan-partial' as const : 'plan-limit' as const };
}

export const disconnectGoogleBusiness = (userId: string, slug: string, channelId: string) => disconnectChannel(provider, userId, slug, channelId);

async function refresh(refreshToken: string) {
  const app = config();
  const reply = await tokenRequest('https://oauth2.googleapis.com/token', new URLSearchParams({
    client_id: app.clientId, client_secret: app.clientSecret, grant_type: 'refresh_token', refresh_token: refreshToken,
  }));
  if (accessEnded(reply?.data)) throw new AccessEndedError('Reconnect the Google Business Profile.');
  const tokens = reply?.ok ? toTokens(reply.data) : null;
  return tokens ? { ...tokens, refresh: tokens.refresh ?? refreshToken } : null;
}

export const googleBusiness: OAuthProviderAdapter = {
  kind: 'oauth', name: 'Google Business Profile', textLimit: 1500, imageCaptionLimit: 1500, configured: googleBusinessConfigured,
  connectionHelp: 'Sign in with the Google account that manages your business on Google Maps. Each business location is added as a channel, and posts appear as updates on your Google listing.',
  async publish(_workspace, channel, _nonce, content, image) {
    const access = await channelAccess(provider, channel.id, channel.workspaceId, refresh);
    if (!access) return { kind: 'failed', error: 'Reconnect the Google Business Profile.' };
    if (!/^accounts\/[^/]+\/locations\/[^/]+$/.test(channel.externalId)) return { kind: 'failed', error: 'Reconnect the Google Business Profile.' };
    const link = content.match(/https?:\/\/\S+/)?.[0];
    const response = await fetch(`https://mybusiness.googleapis.com/v4/${channel.externalId}/localPosts`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        languageCode: 'en', summary: content.slice(0, 1500), topicType: 'STANDARD',
        ...(link ? { callToAction: { actionType: 'LEARN_MORE', url: link } } : {}),
        ...(image?.url && image.type.startsWith('image/') ? { media: [{ mediaFormat: 'PHOTO', sourceUrl: image.url }] } : {}),
      }),
    }).catch(() => null);
    if (!response) return { kind: 'uncertain', error: 'Google did not confirm the update. Check the Business Profile before retrying.' };
    if (response.status === 429) return retryAfter(Number(response.headers.get('Retry-After')) || 60);
    const body = await response.json().catch(() => ({})) as { name?: string; searchUrl?: string; error?: { message?: string } };
    if (response.status === 401) return { kind: 'failed', error: 'Google no longer accepts this connection. Reconnect it.' };
    if (!response.ok || !body.name) return { kind: 'failed', error: `Google rejected the update (${body.error?.message ?? `HTTP ${response.status}`}).`.slice(0, 300) };
    return { kind: 'published', externalId: body.name.slice(0, 255), permalink: body.searchUrl ?? null };
  },
};
