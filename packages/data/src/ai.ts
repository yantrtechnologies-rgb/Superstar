import { randomUUID } from 'node:crypto';
import { type AiKind, type Prisma } from '@prisma/client';
import { AssetStorageError, assetStorageConfigured, readVideo, uploadVideo } from './assets';
import { prisma } from './client';
import type { Currency } from './plans';
import { canWritePosts } from './publishing';
import { WorkspaceAccessError } from './workspaces';

export const aiKinds = ['TEXT', 'IMAGE', 'VIDEO'] as const;
export class AiUnavailableError extends Error {}
export class CreditBalanceError extends Error {}
export class QuoteChangedError extends Error {}

function starterCredits() {
  const value = Number(process.env.AI_STARTER_CREDITS ?? 0);
  return Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000 ? value : 0;
}

export function clippingConfigured() {
  return process.env.MEDIA_CLIPPING_ENABLED === 'true' && assetStorageConfigured();
}

/**
 * Google Gemini (GEMINI_API_KEY) is preferred: one key covers writing, images, video and transcripts, billed by
 * Google after use. Each job costs a fixed number of credits that customers buy in advance, so the price of a
 * credit pack minus Google's cost is the operator's margin. Models and credit costs can be overridden in settings.
 */
export const geminiDefaults = {
  TEXT: { model: 'gemini-3.5-flash-lite', credits: 1 },
  IMAGE: { model: 'gemini-3.1-flash-lite-image', credits: 4 },
  VIDEO: { model: 'gemini-omni-1.2-flash', credits: 75 },
  TRANSCRIBE: { model: 'gemini-3.5-flash-lite', credits: 3 },
} as const;

export function aiProvider(): 'gemini' | 'openai' | null {
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return null;
}

function geminiQuote(kind: Exclude<AiKind, 'CLIP'>) {
  const fallback = geminiDefaults[kind];
  const model = process.env[`GEMINI_${kind}_MODEL`] || fallback.model;
  const credits = Number(process.env[`AI_${kind}_CREDITS`] || fallback.credits);
  if (!Number.isSafeInteger(credits) || credits <= 0 || credits > 100_000) return null;
  if (kind !== 'TEXT' && !assetStorageConfigured()) return null;
  return { credits, model };
}

export function aiQuote(kind: AiKind) {
  if (kind === 'CLIP') return clippingConfigured() ? { credits: 0, model: 'ffmpeg' } : null;
  if (aiProvider() === 'gemini') return geminiQuote(kind);
  if (kind === 'VIDEO') return null;
  const values = {
    TEXT: [process.env.OPENAI_TEXT_MODEL, process.env.AI_TEXT_BASE_CREDITS],
    IMAGE: [process.env.OPENAI_IMAGE_MODEL, process.env.AI_IMAGE_BASE_CREDITS],
    TRANSCRIBE: [process.env.OPENAI_TRANSCRIBE_MODEL, process.env.AI_TRANSCRIBE_BASE_CREDITS],
  };
  const [model, amount] = values[kind];
  const base = Number(amount);
  const markup = Number(process.env.AI_CREDIT_MARKUP ?? 2);
  const credits = Math.ceil(base * markup);
  if (!process.env.OPENAI_API_KEY || !model || !Number.isFinite(base) || base <= 0
    || !Number.isFinite(markup) || markup <= 0 || credits > 1_000_000) return null;
  if (kind !== 'TEXT' && !assetStorageConfigured()) return null;
  return { credits, model };
}

async function initializeAccount(tx: Prisma.TransactionClient, workspaceId: string) {
  const amount = starterCredits();
  const created = await tx.creditAccount.createMany({
    data: { workspaceId, available: amount }, skipDuplicates: true,
  });
  if (created.count && amount) {
    await tx.creditEntry.create({ data: { workspaceId, kind: 'GRANT', delta: amount, reference: 'starter:' + workspaceId } });
  }
}

type StudioJobInput = {
  kind: AiKind;
  prompt: string;
  requestId: string;
  sourceAssetId?: string;
  startSecond?: number;
  durationSeconds?: number;
  postId?: string;
};

async function queueStudioJob(userId: string, slug: string, input: StudioJobInput, confirmedCredits: number) {
  const quote = aiQuote(input.kind);
  if (!quote) throw new AiUnavailableError('Configure the studio job and credit quote.');
  if (confirmedCredits !== quote.credits) throw new QuoteChangedError('The credit quote changed. Review the new price.');
  return prisma.$transaction(async (tx) => {
    const membership = await tx.membership.findFirst({ where: { userId, workspace: { slug } } });
    if (!membership || !canWritePosts(membership.role)) throw new WorkspaceAccessError('You cannot create a studio job.');
    const { workspaceId } = membership;
    if (input.sourceAssetId && !await tx.asset.findFirst({
      where: { id: input.sourceAssetId, workspaceId, type: 'video/mp4' }, select: { id: true },
    })) throw new WorkspaceAccessError('The source video is unavailable.');
    if (input.postId && !await tx.post.findFirst({
      where: { id: input.postId, workspaceId, state: { in: ['DRAFT', 'IN_REVIEW'] } }, select: { id: true },
    })) throw new WorkspaceAccessError('Media can be added only to drafts and posts awaiting approval.');
    if (quote.credits) await initializeAccount(tx, workspaceId);
    const created = await tx.aiJob.createMany({
      data: { workspaceId, ...input, ...quote }, skipDuplicates: true,
    });
    const job = await tx.aiJob.findUniqueOrThrow({
      where: { workspaceId_requestId: { workspaceId, requestId: input.requestId } },
    });
    if (!created.count) {
      if (job.kind !== input.kind || job.prompt !== input.prompt || job.credits !== quote.credits || job.model !== quote.model
        || job.sourceAssetId !== (input.sourceAssetId ?? null) || job.startSecond !== (input.startSecond ?? null)
        || job.durationSeconds !== (input.durationSeconds ?? null)) {
        throw new QuoteChangedError('Refresh before submitting another studio job.');
      }
      return job;
    }
    if (!quote.credits) return job;
    const reserved = await tx.creditAccount.updateMany({
      where: { workspaceId, available: { gte: quote.credits } },
      data: { available: { decrement: quote.credits } },
    });
    if (!reserved.count) throw new CreditBalanceError('This workspace has insufficient AI credits.');
    await tx.creditEntry.create({
      data: { workspaceId, kind: 'RESERVE', delta: -quote.credits, reference: 'reserve:' + job.id },
    });
    return job;
  });
}

export async function queueAiJob(
  userId: string, slug: string, kind: (typeof aiKinds)[number], prompt: string,
  confirmedCredits: number, requestId: string = randomUUID(),
) {
  const text = prompt.trim();
  if (!text || text.length > 4000) throw new WorkspaceAccessError('Use a prompt of up to 4,000 characters.');
  return queueStudioJob(userId, slug, { kind, prompt: text, requestId }, confirmedCredits);
}

/** AI credit packs: rupee prices are before GST (added at checkout); dollar prices are for customers outside India. */
export const creditPacks = {
  starter: { name: 'Starter', credits: 100, priceInr: 199, priceUsd: 3 },
  growth: { name: 'Growth', credits: 500, priceInr: 799, priceUsd: 12 },
  pro: { name: 'Pro', credits: 1500, priceInr: 1999, priceUsd: 29 },
} as const;
export type CreditPackId = keyof typeof creditPacks;
export const creditPackIds = Object.keys(creditPacks) as CreditPackId[];

/** A pack's price before tax, in whole rupees or dollars. */
export function creditPackPrice(pack: CreditPackId, currency: Currency) {
  return currency === 'USD' ? creditPacks[pack].priceUsd : creditPacks[pack].priceInr;
}

/** Records a pending pack purchase (amount in paise or cents); the caller attaches the Razorpay payment link. */
export async function startCreditPurchase(userId: string, slug: string, pack: CreditPackId, amountPaise: number, currency: Currency) {
  const membership = await prisma.membership.findFirst({ where: { userId, workspace: { slug } }, include: { workspace: true } });
  if (!membership || !['OWNER', 'ADMIN'].includes(membership.role)) throw new WorkspaceAccessError('Only owners and admins can buy credits.');
  return prisma.creditPurchase.create({
    data: { workspaceId: membership.workspaceId, userId, pack, credits: creditPacks[pack].credits, amountPaise, currency },
    include: { workspace: { select: { slug: true, name: true } } },
  });
}

export function attachCreditPaymentLink(id: string, paymentLinkId: string, shortUrl: string) {
  return prisma.creditPurchase.update({ where: { id }, data: { paymentLinkId, shortUrl } });
}

/**
 * Grants a paid pack exactly once. Safe to call from both the payment redirect and the webhook: the credit entry
 * reference is unique, and the purchase row is only moved to "paid" once.
 */
export async function completeCreditPurchase(paymentLinkId: string, paymentId: string | null, amountPaid: number, currency: string) {
  return prisma.$transaction(async (tx) => {
    const purchase = await tx.creditPurchase.findUnique({ where: { paymentLinkId } });
    if (!purchase) return null;
    if (purchase.status === 'paid') return purchase;
    if (currency !== purchase.currency) throw new Error('The payment is in a different currency from the pack.');
    if (amountPaid < purchase.amountPaise) throw new Error('Paid amount is lower than the pack price.');
    const claimed = await tx.creditPurchase.updateMany({
      where: { id: purchase.id, status: { not: 'paid' } }, data: { status: 'paid', paymentId, paidAt: new Date() },
    });
    if (!claimed.count) return purchase;
    await initializeAccount(tx, purchase.workspaceId);
    await tx.creditEntry.create({
      data: { workspaceId: purchase.workspaceId, kind: 'PURCHASE', delta: purchase.credits, reference: 'purchase:' + purchase.id },
    });
    await tx.creditAccount.update({ where: { workspaceId: purchase.workspaceId }, data: { available: { increment: purchase.credits } } });
    return { ...purchase, status: 'paid' };
  });
}

export function validClipRange(startSecond: number, durationSeconds: number) {
  return Number.isInteger(startSecond) && startSecond >= 0 && startSecond <= 3600
    && Number.isInteger(durationSeconds) && durationSeconds >= 1 && durationSeconds <= 60;
}

export async function queueClip(
  userId: string, slug: string, sourceAssetId: string, startSecond: number, durationSeconds: number,
  requestId: string = randomUUID(),
) {
  if (!validClipRange(startSecond, durationSeconds)) throw new WorkspaceAccessError('Choose a clip of 1 to 60 seconds.');
  return queueStudioJob(userId, slug, {
    kind: 'CLIP', prompt: 'MP4 clip', requestId, sourceAssetId, startSecond, durationSeconds,
  }, 0);
}

export function queueTranscription(
  userId: string, slug: string, sourceAssetId: string, confirmedCredits: number, requestId: string = randomUUID(),
) {
  return queueStudioJob(userId, slug, { kind: 'TRANSCRIBE', prompt: 'Video audio transcription', requestId, sourceAssetId }, confirmedCredits);
}

export async function saveStudioVideo(userId: string, slug: string, rawLabel: string, bytes: Uint8Array<ArrayBuffer>) {
  const membership = await prisma.membership.findFirst({ where: { userId, workspace: { slug } } });
  if (!membership || !canWritePosts(membership.role)) throw new WorkspaceAccessError('You cannot upload workspace video.');
  const { workspaceId } = membership;
  const uploaded = await uploadVideo(workspaceId, bytes);
  const label = rawLabel.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) || 'Uploaded video';
  return prisma.asset.create({ data: { workspaceId, ...uploaded, label } });
}

async function refund(tx: Prisma.TransactionClient, job: { id: string; workspaceId: string; credits: number }) {
  if (!job.credits) return;
  await tx.creditEntry.create({
    data: { workspaceId: job.workspaceId, kind: 'REFUND', delta: job.credits, reference: 'refund:' + job.id },
  });
  await tx.creditAccount.update({ where: { workspaceId: job.workspaceId }, data: { available: { increment: job.credits } } });
}

export async function cancelAiJob(userId: string, slug: string, id: string) {
  return prisma.$transaction(async (tx) => {
    const membership = await tx.membership.findFirst({ where: { userId, workspace: { slug } } });
    if (!membership || !canWritePosts(membership.role)) throw new WorkspaceAccessError('You cannot cancel this AI job.');
    const [job] = await tx.aiJob.updateManyAndReturn({
      where: { id, workspaceId: membership.workspaceId, state: 'QUEUED' },
      data: { state: 'CANCELED', finishedAt: new Date() },
    });
    if (!job) throw new WorkspaceAccessError('Only queued jobs can be canceled.');
    await refund(tx, job);
  });
}

type AiOutcome =
  | { type: 'success'; providerRef: string | null; text?: string; asset?: { key: string; type: string; size: number; checksum: string; label?: string } }
  | { type: 'failed'; error: string; providerRef?: string | null };

export async function finalizeAiJob(id: string, outcome: AiOutcome) {
  return prisma.$transaction(async (tx) => {
    const [job] = await tx.aiJob.updateManyAndReturn({
      where: { id, state: 'RUNNING' },
      data: {
        state: outcome.type === 'success' ? 'SUCCEEDED' : 'FAILED',
        error: outcome.type === 'failed' ? outcome.error : null,
        providerRef: outcome.providerRef ?? null,
        finishedAt: new Date(),
      },
    });
    if (!job) return;
    if (outcome.type === 'failed') {
      await refund(tx, job);
      return;
    }
    const asset = outcome.asset ? await tx.asset.create({ data: { workspaceId: job.workspaceId, ...outcome.asset } }) : null;
    await tx.aiJob.update({
      where: { id }, data: { outputText: outcome.text ?? null, assetId: asset?.id ?? null },
    });
    if (asset && job.postId) await attachToPost(tx, job.postId, job.workspaceId, asset.id, asset.type);
    if (job.credits) await tx.creditEntry.create({
      data: { workspaceId: job.workspaceId, kind: 'CAPTURE', delta: 0, reference: 'capture:' + id },
    });
  });
}

/**
 * Puts a finished AI image or video on its post, only while the post is still a draft or awaiting approval (an
 * approved revision never changes behind the reviewer's back). A video replaces the post's media (networks take a
 * video on its own); an image is added after any existing images.
 */
async function attachToPost(tx: Prisma.TransactionClient, postId: string, workspaceId: string, assetId: string, type: string) {
  const post = await tx.post.findFirst({ where: { id: postId, workspaceId, state: { in: ['DRAFT', 'IN_REVIEW'] } } });
  if (!post) return;
  const revision = await tx.postRevision.findUnique({ where: { postId_number: { postId, number: post.revision } } });
  if (!revision) return;
  const current = revision.mediaIds.length ? revision.mediaIds : revision.assetId ? [revision.assetId] : [];
  const kinds = current.length ? await tx.asset.findMany({ where: { id: { in: current } }, select: { id: true, type: true } }) : [];
  const images = current.filter((id) => kinds.find((asset) => asset.id === id)?.type.startsWith('image/'));
  const mediaIds = type === 'video/mp4' ? [assetId] : [...images, assetId].slice(-10);
  await tx.postRevision.update({ where: { postId_number: { postId, number: post.revision } }, data: { mediaIds, assetId: null } });
}

function hookAndScript(content: string) {
  const lines = content.split('\n').map((line) => line.trim()).filter((line) => line && !/^https?:\/\//.test(line) && !/^#/.test(line));
  // Hook = the post's opening sentence; script = everything after it (links and hashtag lines left out).
  const text = lines.join(' ');
  const end = text.search(/[.!?](\s|$)/);
  const hook = (end > 0 ? text.slice(0, end + 1) : text).slice(0, 300);
  const script = text.slice(hook.length).trim().slice(0, 900);
  return { hook, script };
}

/** Queues an AI image or video built from a post's hook (first line) and script (the rest), attached when ready. */
export async function queuePostMedia(userId: string, slug: string, postId: string, kind: 'IMAGE' | 'VIDEO', confirmedCredits: number) {
  const post = await prisma.post.findFirst({
    where: { id: postId, workspace: { slug, memberships: { some: { userId } } } },
    include: { revisions: { orderBy: { number: 'desc' }, take: 1 } },
  });
  const content = post?.revisions[0]?.content.trim();
  if (!post || !content) throw new WorkspaceAccessError('That post is unavailable.');
  const { hook, script } = hookAndScript(content);
  const prompt = kind === 'IMAGE'
    ? [
      'Create an eye-catching, professional square image for a social media post.',
      `The post opens with this hook: "${hook}"`,
      script ? `The post is about: ${script}` : '',
      'Show the idea visually with people, objects or scenes. Modern, bright, clean style.',
      'Do not put any words, letters, numbers or logos in the image.',
    ].filter(Boolean).join('\n')
    : [
      'Create a short vertical social media video (about 8 seconds) for this post.',
      `Opening shot: a striking visual that matches the hook "${hook}".`,
      script ? `Then show, scene by scene, the key message: ${script.slice(0, 600)}` : '',
      'Modern, upbeat, professional look with natural motion and light background music.',
      'No on-screen text, captions or logos.',
    ].filter(Boolean).join('\n');
  return queueStudioJob(userId, slug, { kind, prompt: prompt.slice(0, 4000), requestId: randomUUID(), postId }, confirmedCredits);
}

/** AI images/videos being made for posts (and ones that failed in the last day), keyed by post. */
export async function postMediaJobs(userId: string, slug: string) {
  const jobs = await prisma.aiJob.findMany({
    where: {
      postId: { not: null }, workspace: { slug, memberships: { some: { userId } } },
      OR: [{ state: { in: ['QUEUED', 'RUNNING'] } }, { state: 'FAILED', finishedAt: { gte: new Date(Date.now() - 86_400_000) } }],
    },
    orderBy: { createdAt: 'desc' }, select: { postId: true, kind: true, state: true, error: true },
  });
  const byPost = new Map<string, typeof jobs>();
  for (const job of jobs) byPost.set(job.postId!, [...(byPost.get(job.postId!) ?? []), job]);
  return byPost;
}

export async function studioHistory(userId: string, slug: string) {
  const workspace = await prisma.workspace.findFirst({
    where: { slug, memberships: { some: { userId } } },
    select: {
      creditAccount: { select: { available: true, entries: {
        orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, delta: true, kind: true },
      } } },
      assets: {
        where: { type: 'video/mp4' }, orderBy: { createdAt: 'desc' }, take: 30,
        select: { id: true, label: true },
      },
      aiJobs: {
        orderBy: { createdAt: 'desc' }, take: 30,
        select: { id: true, kind: true, state: true, prompt: true, credits: true, outputText: true, assetId: true, error: true, startSecond: true, durationSeconds: true },
      },
    },
  });
  return workspace && {
    available: workspace.creditAccount?.available ?? starterCredits(),
    entries: workspace.creditAccount?.entries ?? [],
    jobs: workspace.aiJobs,
    videos: workspace.assets,
  };
}

export function studioAsset(userId: string, slug: string, id: string) {
  return prisma.asset.findFirst({
    where: {
      id, workspace: { slug, memberships: { some: { userId } } },
      OR: [{ type: 'video/mp4' }, { aiJobs: { some: { state: 'SUCCEEDED' } } }],
    },
  });
}

export async function readStudioJobVideo(workspaceId: string, sourceAssetId: string | null) {
  const source = sourceAssetId && await prisma.asset.findFirst({
    where: { id: sourceAssetId, workspaceId, type: 'video/mp4' },
  });
  if (!source) throw new AssetStorageError('The workspace source video is unavailable.');
  return readVideo(source, workspaceId);
}
