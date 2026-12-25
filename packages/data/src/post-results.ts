// Likes, comments, shares (and, once Meta approves it, views and reach) of posts Superstar published to Facebook Pages
// and Instagram. The worker refreshes them in the background; the Analytics page shows the latest saved numbers.
import { z } from 'zod';
import { prisma } from './client';
import type { InstagramCall } from './instagram-publish';
import { instagramDirectCall } from './instagram-direct';
import { metaCredentials, metaRequest } from './meta';
import { metaInsightsEnabled } from './meta-insights';
import { ProviderConfigurationError } from './provider-contract';
import { canWritePosts } from './publishing';
import { WorkspaceAccessError } from './workspaces';

export const resultProviders = ['facebook', 'instagram', 'instagram-direct'] as const;
type ResultProvider = (typeof resultProviders)[number];

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** Results are collected for this long after publishing; the last numbers stay visible afterwards. */
const COLLECT_FOR = 30 * DAY;
/** The button reaches as far back as the longest date range on the Analytics page. */
const REFRESH_FOR = 90 * DAY;

/** null means the network didn't give this number, which is different from zero. */
export type PostNumbers = {
  likes: number | null; comments: number | null; shares: number | null;
  saves: number | null; views: number | null; reach: number | null;
};
type Outcome = { kind: 'ok'; numbers: PostNumbers } | { kind: 'failed'; error: string } | { kind: 'later' };

const none: PostNumbers = { likes: null, comments: null, shares: null, saves: null, views: null, reach: null };
const total = z.object({ summary: z.object({ total_count: z.number().int().nonnegative() }) }).optional().catch(undefined);
const facebookPost = z.object({
  reactions: total, likes: total, comments: total, shares: z.object({ count: z.number().int().nonnegative() }).optional().catch(undefined),
});
const instagramPost = z.object({
  like_count: z.number().int().nonnegative().optional().catch(undefined),
  comments_count: z.number().int().nonnegative().optional().catch(undefined),
});
const insightList = z.object({ data: z.array(z.object({
  name: z.string(),
  values: z.array(z.object({ value: z.unknown() })).optional(),
  total_value: z.object({ value: z.unknown() }).optional(),
})) });

const UNREADABLE = 'The network didn’t share results for this post. It may have been deleted there, or the channel needs reconnecting.';
const EXPIRED = 'The connection expired. Reconnect this channel on the Channels page.';

/** Extra numbers that need Meta's insights permission. Never fails the refresh: without access they stay empty. */
async function insights(call: InstagramCall, id: string, metrics: string[]) {
  const found = new Map<string, number>();
  if (!metaInsightsEnabled()) return found;
  const result = await call(`${id}/insights?metric=${metrics.join(',')}`);
  if (result.kind !== 'ok') return found;
  for (const item of insightList.safeParse(result.json).data?.data ?? []) {
    const value = item.values?.[0]?.value ?? item.total_value?.value;
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) found.set(item.name, value);
  }
  return found;
}

const unread = (kind: 'failed' | 'uncertain' | 'retry'): Outcome => kind === 'failed' ? { kind: 'failed', error: UNREADABLE } : { kind: 'later' };

async function readFacebook(call: InstagramCall, id: string): Promise<Outcome> {
  // Feed posts are "<page>_<post>". Videos and Reels have a plain id, which has likes but no reactions or shares.
  const feedPost = id.includes('_');
  const fields = [feedPost ? 'reactions.summary(total_count).limit(0)' : 'likes.summary(true).limit(0)',
    `comments.filter(stream).summary(${feedPost ? 'total_count' : 'true'}).limit(0)`, ...(feedPost ? ['shares'] : [])];
  const result = await call(`${id}?fields=${encodeURIComponent(fields.join(','))}`);
  if (result.kind !== 'ok') return unread(result.kind);
  const post = facebookPost.safeParse(result.json);
  if (!post.success) return { kind: 'later' };
  const extra = feedPost ? await insights(call, id, ['post_media_view', 'post_total_media_view_unique']) : new Map<string, number>();
  return { kind: 'ok', numbers: {
    ...none,
    likes: (post.data.reactions ?? post.data.likes)?.summary.total_count ?? null,
    comments: post.data.comments?.summary.total_count ?? null,
    // Facebook leaves "shares" out until someone shares the post.
    shares: feedPost ? post.data.shares?.count ?? 0 : null,
    views: extra.get('post_media_view') ?? null, reach: extra.get('post_total_media_view_unique') ?? null,
  } };
}

async function readInstagram(call: InstagramCall, id: string): Promise<Outcome> {
  const result = await call(`${id}?fields=like_count,comments_count`);
  if (result.kind !== 'ok') return unread(result.kind);
  const post = instagramPost.safeParse(result.json);
  if (!post.success) return { kind: 'later' };
  const extra = await insights(call, id, ['views', 'reach', 'saved', 'shares']);
  return { kind: 'ok', numbers: {
    // An account that hides its like count gives no number.
    likes: post.data.like_count ?? null, comments: post.data.comments_count ?? null,
    shares: extra.get('shares') ?? null, saves: extra.get('saved') ?? null,
    views: extra.get('views') ?? null, reach: extra.get('reach') ?? null,
  } };
}

type Target = { id: string; externalId: string | null; channel: { id: string; workspaceId: string; provider: string } };

async function read({ externalId, channel }: Target): Promise<Outcome> {
  if (!externalId || !/^[0-9]+(_[0-9]+)?$/.test(externalId)) return { kind: 'failed', error: UNREADABLE };
  const provider = channel.provider as ResultProvider;
  try {
    if (provider === 'instagram-direct') {
      const call = await instagramDirectCall(channel.id, channel.workspaceId);
      return call ? await readInstagram(call, externalId) : { kind: 'failed', error: EXPIRED };
    }
    const token = await metaCredentials(provider, channel.id, channel.workspaceId);
    const call: InstagramCall = (path) => metaRequest(path, token);
    return provider === 'facebook' ? await readFacebook(call, externalId) : await readInstagram(call, externalId);
  } catch (error) {
    if (error instanceof ProviderConfigurationError) return { kind: 'failed', error: EXPIRED };
    throw error;
  }
}

async function collect(target: Target) {
  const outcome = await read(target);
  const checkedAt = new Date();
  // A failed or postponed check keeps the numbers from the last successful one.
  const values = outcome.kind === 'ok' ? { ...outcome.numbers, collectedAt: checkedAt, error: null }
    : outcome.kind === 'failed' ? { error: outcome.error } : {};
  await prisma.postResult.upsert({
    where: { destinationId: target.id }, create: { destinationId: target.id, checkedAt, ...values }, update: { checkedAt, ...values },
  });
}

/** Reads the targets a few at a time; one that breaks never stops the others. */
async function collectAll(targets: Target[]) {
  for (let index = 0; index < targets.length; index += 5) {
    const results = await Promise.allSettled(targets.slice(index, index + 5).map(collect));
    for (const result of results) {
      if (result.status === 'rejected') {
        console.error(JSON.stringify({ event: 'post_results.failed', error: result.reason instanceof Error ? result.reason.message.slice(0, 300) : 'unknown' }));
      }
    }
  }
  return targets.length;
}

const collectable = (since: Date) => ({
  state: 'PUBLISHED' as const, threadIndex: 0, externalId: { not: null }, startedAt: { gte: since },
});
const targetFields = { id: true, externalId: true, channel: { select: { id: true, workspaceId: true, provider: true } } } as const;

/** Worker: refreshes posts that are due. New posts are checked hourly for two days, then twice a day up to 30 days. */
export async function collectDuePostResults(limit = 25) {
  const now = Date.now();
  return collectAll(await prisma.destination.findMany({
    where: {
      ...collectable(new Date(now - COLLECT_FOR)),
      channel: { provider: { in: [...resultProviders] }, credential: { is: { revokedAt: null, accessExpiresAt: { gt: new Date(now) } } } },
      OR: [
        { result: { is: null } },
        { result: { is: { checkedAt: { lt: new Date(now - 12 * HOUR) } } } },
        { startedAt: { gte: new Date(now - 2 * DAY) }, result: { is: { checkedAt: { lt: new Date(now - HOUR) } } } },
      ],
    },
    orderBy: { startedAt: 'desc' }, take: limit, select: targetFields,
  }));
}

/** The "Refresh results" button: checks the newest posts now, at most once every five minutes each. */
export async function refreshPostResults(userId: string, slug: string) {
  const membership = await prisma.membership.findFirst({ where: { userId, workspace: { slug } } });
  if (!membership || !canWritePosts(membership.role)) throw new WorkspaceAccessError('Results refresh unavailable.');
  return collectAll(await prisma.destination.findMany({
    where: {
      ...collectable(new Date(Date.now() - REFRESH_FOR)),
      channel: { workspaceId: membership.workspaceId, provider: { in: [...resultProviders] } },
      OR: [{ result: { is: null } }, { result: { is: { checkedAt: { lt: new Date(Date.now() - 5 * 60_000) } } } }],
    },
    orderBy: { startedAt: 'desc' }, take: 20, select: targetFields,
  }));
}

/** Facebook and Instagram posts published since `start`, newest first, with their latest saved numbers. */
export async function workspacePostResults(userId: string, slug: string, start: Date) {
  const rows = await prisma.destination.findMany({
    where: {
      ...collectable(start),
      channel: { workspace: { slug, memberships: { some: { userId } } }, provider: { in: [...resultProviders] } },
    },
    orderBy: { startedAt: 'desc' }, take: 100,
    select: {
      id: true, revision: true, permalink: true, startedAt: true, result: true,
      channel: { select: { id: true, name: true, provider: true } },
      post: { select: { revisions: { select: { number: true, content: true, overrides: true, formats: true } } } },
    },
  });
  const perChannel = (value: unknown, channelId: string) => z.record(z.string(), z.unknown()).safeParse(value).data?.[channelId];
  return rows.map(({ post, revision, ...row }) => {
    const version = post.revisions.find(({ number }) => number === revision);
    const text = perChannel(version?.overrides, row.channel.id);
    const format = perChannel(version?.formats, row.channel.id);
    return {
      ...row,
      excerpt: (typeof text === 'string' && text ? text : version?.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 100),
      format: (format === 'story' || format === 'reel' ? format : 'post') as 'post' | 'reel' | 'story',
    };
  });
}
