import { expect, test, type Page } from '@playwright/test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

type CapturedEmail = { to: string | string[]; subject: string; text: string };

async function capturedMail(email: string, subject: string) {
  const mailFile = process.env.CADENCEDESK_E2E_MAIL_FILE;
  if (!mailFile) throw new Error('Missing email capture file');
  const contents = await readFile(mailFile, 'utf8');
  return contents.trim().split('\n').map((line) => JSON.parse(line) as CapturedEmail)
    .findLast((message) => [message.to].flat().includes(email) && message.subject === subject);
}

async function signIn(page: Page, email: string) {
  const response = await page.goto('/login');
  // The page has a password form and a sign-in-link form, each with an "Email address" field; use the link form.
  const field = page.locator('#email');
  try {
    await field.waitFor({ timeout: 15_000 });
  } catch {
    const html = (await page.content()).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<link[^>]*>/g, '');
    throw new Error(`The sign-in page has no sign-in-link form (HTTP ${response?.status()} at ${page.url()}). HTML: ${html.slice(0, 1500)}`);
  }
  await field.fill(email);
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  const message = await capturedMail(email, 'Confirm your email to sign in to Superstar');
  const link = message?.text.match(/https?:\/\/\S+/)?.[0];
  if (!link) throw new Error('Sign-in email has no callback URL');
  // An email security scanner opens the link first; that must not use up the one-time sign-in.
  expect((await page.request.get(link)).ok()).toBe(true);
  await page.goto(link);
  // The email link opens a confirm page (so email scanners cannot use the one-time link up); press its button.
  await expect(page.getByRole('heading', { name: 'Confirm sign-in' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in to Superstar' }).click();
  await expect(page.getByRole('heading', { name: 'Your workspaces' })).toBeVisible();
}

async function createWorkspace(page: Page, name: string) {
  await page.goto('/app');
  await page.getByLabel('Workspace name').fill(name);
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** The composer's channel toggles (buttons with aria-pressed). */
function composerChannel(page: Page, name: string | RegExp) {
  return page.getByRole('group', { name: 'Channels to publish to' }).getByRole('button', { name, exact: typeof name === 'string' });
}

/** Opens the composer, writes the text and selects the channels. */
async function composePost(page: Page, path: string, text: string, channels: string[]) {
  await page.goto(path + '/posts/new');
  await page.locator('#composer-text').fill(text);
  for (const name of channels) {
    await composerChannel(page, name).click();
    await expect(composerChannel(page, name)).toHaveAttribute('aria-pressed', 'true');
  }
}

/** Fills the Automations feed form with the allowlisted test feed instead of the default Google News search. */
async function addOwnFeed(page: Page, topic: string) {
  await page.getByLabel('Your topic of interest').fill(topic);
  await page.getByRole('checkbox', { name: /^Google News/ }).uncheck();
  await page.getByRole('checkbox', { name: /^My own feed link/ }).check();
  await page.getByLabel('Your feed link', { exact: true }).fill('https://news.example.invalid/feed.xml');
}

/** A datetime-local value in the browser's (here: this machine's) time zone. */
function localInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

test('magic link, invitations, workspace switching, and tenant isolation', async ({ browser, page }) => {
  const run = randomUUID();
  const owner = `owner-${run}@example.invalid`;
  const reviewer = `reviewer-${run}@example.invalid`;
  await signIn(page, owner);
  const studio = await createWorkspace(page, 'Northlight Studio');
  const secret = await createWorkspace(page, 'Private Editorial');
  await page.getByRole('navigation', { name: 'Switch workspace' })
    .getByRole('link', { name: 'Northlight Studio' }).click();
  await expect(page).toHaveURL(studio);
  await page.getByRole('link', { name: 'Team settings', exact: true }).click();
  await page.getByLabel('Email address').fill(reviewer);
  await page.getByLabel('Workspace role').selectOption('REVIEWER');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByRole('status')).toHaveText('Invitation sent.');
  // The invitation names who sent it and the workspace, so it reads as mail from a person.
  const invitation = await capturedMail(reviewer, `${owner} invited you to Northlight Studio on Superstar`);
  expect(invitation).toBeDefined();
  expect(invitation!.text).toContain('join the Northlight Studio workspace on Superstar as a reviewer');

  const client = await browser.newPage();
  try {
    await signIn(client, reviewer);
    await client.getByRole('button', { name: 'Accept invitation' }).click();
    await expect(client).toHaveURL(studio);
    await expect(client.getByText('reviewer', { exact: true })).toBeVisible();
    await client.goto(studio + '/settings');
    await expect(client.getByRole('button', { name: 'Send invitation' })).toHaveCount(0);

    const denied = await client.goto(secret + '/settings');
    expect(denied?.status()).toBe(404);
    await expect(client.getByText('Private Editorial')).toHaveCount(0);

    await client.goto(studio);
    await client.getByText('Account menu').or(client.getByLabel('Account menu')).first().click();
    await client.getByRole('button', { name: 'Sign out' }).click();
    await expect(client).toHaveURL('/');
    await client.goto(studio);
    await expect(client).toHaveURL('/login');
  } finally {
    await client.close();
  }
});

test('workspace commands reject unauthorized invitations and claims', async () => {
  const { prisma, createWorkspace, inviteMember, acceptInvitation, WorkspaceAccessError } =
    await import('../../packages/data/dist/index.js');
  const run = randomUUID();
  const [owner, outsider, recipient] = await Promise.all(
    ['owner', 'outsider', 'recipient'].map((name) => prisma.user.create({
      data: { email: `${name}-${run}@example.invalid`, emailVerified: new Date() },
    })),
  );
  const workspace = await createWorkspace(owner.id, 'Isolation Fixture', 'UTC');
  try {
    await expect(inviteMember(outsider.id, workspace.slug, recipient.email, 'VIEWER'))
      .rejects.toBeInstanceOf(WorkspaceAccessError);
    await inviteMember(owner.id, workspace.slug, recipient.email, 'REVIEWER');
    const invitation = await prisma.invitation.findUniqueOrThrow({
      where: { workspaceId_email: { workspaceId: workspace.id, email: recipient.email } },
    });
    await expect(acceptInvitation(outsider.id, invitation.id)).rejects.toBeInstanceOf(WorkspaceAccessError);
    await acceptInvitation(recipient.id, invitation.id);
    await expect(acceptInvitation(recipient.id, invitation.id)).rejects.toBeInstanceOf(WorkspaceAccessError);
    await expect(inviteMember(recipient.id, workspace.slug, outsider.email, 'VIEWER'))
      .rejects.toBeInstanceOf(WorkspaceAccessError);
    expect(await prisma.membership.count({ where: { workspaceId: workspace.id } })).toBe(2);
    expect(await prisma.auditEvent.count({ where: { workspaceId: workspace.id } })).toBe(3);
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, outsider.id, recipient.id] } } });
    await prisma.$disconnect();
  }
});

test('compose, approve and schedule a post from the workspace on mobile', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  await page.setViewportSize({ width: 390, height: 844 });
  const email = `publisher-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Daybreak Studio');
  const slug = path.split('/').at(-1);
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug } });
  try {
    await prisma.channel.create({
      data: {
        workspaceId: workspace.id, provider: 'discord', name: 'studio-news',
        externalId: '123456789012345671', guildId: '123456789012345670',
      },
    });
    const menu = page.getByRole('navigation', { name: 'Workspace navigation' });
    await menu.getByRole('link', { name: 'Posts', exact: true }).click();
    await page.getByRole('link', { name: '+ Create post', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Create post' })).toBeVisible();
    await page.locator('#composer-text').fill('Tomorrow’s studio update');
    await composerChannel(page, 'studio-news').click();
    // The composer's date field is in the browser's time zone. Scheduling as an owner approves the revision too.
    await page.getByLabel('Date and time').fill(localInput(new Date(Date.now() + 24 * 60 * 60_000)));
    await page.getByRole('button', { name: 'Schedule', exact: true }).click();
    await expect(page).toHaveURL(/\/calendar\?status=scheduled$/);
    await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();
    await page.getByRole('navigation', { name: 'Calendar view' }).getByRole('link', { name: 'List' }).click();
    await expect(page.getByRole('link', { name: /Tomorrow’s studio update/ })).toBeVisible();
    await menu.getByRole('link', { name: 'Posts', exact: true }).click();
    await expect(page.getByRole('article').getByText('studio-news · scheduled')).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('connect and disconnect a LinkedIn profile through the OAuth callback', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `oauth-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'LinkedIn Test Workspace');
  const slug = path.split('/').at(-1);
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug } });
  try {
    await page.route(/^https:\/\/www\.linkedin\.com\/oauth\/v2\/authorization\?/, async (route) => {
      const authorization = new URL(route.request().url());
      const callback = new URL(authorization.searchParams.get('redirect_uri')!);
      expect(callback.pathname).toBe('/api/connect/linkedin');
      callback.searchParams.set('state', authorization.searchParams.get('state')!);
      callback.searchParams.set('code', 'playwright-linkedin-code');
      await route.fulfill({ status: 303, headers: { Location: callback.href }, body: '' });
    });
    await page.getByRole('link', { name: 'Channels', exact: true }).click();
    await page.getByRole('button', { name: 'Authorize or reconnect LinkedIn', exact: true }).click();
    await expect(page.getByRole('status')).toHaveText('Channel connected.');
    await expect(page.getByText('Authorized', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Disconnect Browser Fixture Member' }).click();
    await expect(page.getByText('Reconnect required', { exact: true })).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('connect YouTube and X through their OAuth callbacks and enable destinations', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `youtube-x-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Video and X Workspace');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    await page.route(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/, async (route) => {
      const authorization = new URL(route.request().url());
      const callback = new URL(authorization.searchParams.get('redirect_uri')!);
      expect(callback.pathname).toBe('/api/connect/youtube');
      callback.searchParams.set('state', authorization.searchParams.get('state')!);
      callback.searchParams.set('code', 'fixture-youtube-code');
      await route.fulfill({ status: 303, headers: { Location: callback.href }, body: '' });
    });
    await page.route(/^https:\/\/x\.com\/i\/oauth2\/authorize\?/, async (route) => {
      const authorization = new URL(route.request().url());
      const callback = new URL(authorization.searchParams.get('redirect_uri')!);
      expect(callback.pathname).toBe('/api/connect/x');
      callback.searchParams.set('state', authorization.searchParams.get('state')!);
      callback.searchParams.set('code', 'fixture-x-code');
      await route.fulfill({ status: 303, headers: { Location: callback.href }, body: '' });
    });
    await page.goto(path + '/channels');
    await page.getByRole('button', { name: 'Authorize or reconnect YouTube channel' }).click();
    await expect(page.getByRole('status')).toHaveText('Channel connected.');
    // Wait for X's return to Channels to finish before navigating again (the redirect otherwise interrupts it).
    const xReturn = page.waitForResponse((response) => response.url().includes('/api/connect/x?'));
    await page.getByRole('button', { name: 'Authorize or reconnect X account' }).click();
    await xReturn;
    await page.waitForLoadState('load');
    await expect(page.getByRole('status')).toHaveText('Channel connected.');
    await expect.poll(() => prisma.channel.count({
      where: { workspaceId: workspace.id, provider: { in: ['youtube', 'x'] } },
    })).toBe(2);
    await composePost(page, path, 'Connector destination verification', []);
    await expect(composerChannel(page, /Fixture YouTube/)).toBeEnabled();
    await expect(composerChannel(page, /@fixture_x/)).toBeEnabled();

    // Typing in a channel's tab changes the text for that channel only.
    await composerChannel(page, /@fixture_x/).click();
    await composerChannel(page, /Fixture YouTube/).click();
    const text = page.locator('#composer-text');
    await page.getByRole('tab', { name: /Fixture YouTube/ }).click();
    await expect(text).toHaveCount(0);
    const title = page.getByLabel(/^Video title/);
    await expect(title).toHaveValue('Connector destination verification');
    await title.fill('');
    await page.getByLabel('Video description').fill('A description for YouTube');
    await page.getByRole('button', { name: 'Post now', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Before this can be posted:' })).toContainText('Fixture YouTube: add a video title.');
    await title.fill('A title for YouTube');
    await expect(page.getByLabel('Preview')).toContainText('A title for YouTube');
    await page.getByRole('tab', { name: /@fixture_x/ }).click();
    await expect(text).toHaveValue('Connector destination verification');
    await expect(title).toHaveCount(0);
    await text.fill('A caption for X');
    await page.getByRole('tab', { name: 'All channels' }).click();
    await expect(title).toHaveValue('A title for YouTube');
    await expect(text).toHaveValue('Connector destination verification');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('Custom text for 2 channels')).toBeVisible();
    const saved = await prisma.postRevision.findFirstOrThrow({ where: { post: { workspaceId: workspace.id } } });
    expect(saved.content).toBe('Connector destination verification');
    expect(Object.values(saved.overrides as Record<string, string>).sort()).toEqual(['A caption for X', 'A title for YouTube\nA description for YouTube']);
    await prisma.post.deleteMany({ where: { workspaceId: workspace.id } });
    await composePost(page, path, 'Connector destination verification', []);

    // Only YouTube asks who can watch; the choice is saved with the draft and shown to approvers.
    await composerChannel(page, /@fixture_x/).click();
    await expect(page.getByLabel(/^Who can watch on/)).toHaveCount(0);
    await composerChannel(page, /Fixture YouTube/).click();
    await expect(page.getByLabel(/^Who can watch on/)).toHaveValue('private');
    await page.getByLabel(/^Who can watch on/).selectOption('unlisted');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText(/^Channels: .*Fixture YouTube.* \(Unlisted\)/)).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('an owner changes the time zone, and approval times use it', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `zone-owner-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Saffron Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    await prisma.channel.create({
      data: { workspaceId: workspace.id, provider: 'discord', name: '#saffron-news',
        externalId: '123456789012345681', guildId: '123456789012345680' },
    });
    await page.goto(path + '/settings');
    await page.getByLabel('Workspace time zone').selectOption('Asia/Kolkata');
    await page.getByRole('button', { name: 'Save time zone' }).click();
    await expect(page.getByRole('status')).toHaveText('Time zone saved.');
    await expect(page.getByLabel('Workspace time zone')).toHaveValue('Asia/Kolkata');

    await page.goto(path + '/channels/organization');
    await expect(page.getByText('Posting slots use Asia/Kolkata.')).toBeVisible();
    await expect(page.getByRole('heading', { name: '#saffron-news', exact: true })).toBeVisible();

    // The posting buttons always respond: with something missing they say what, and nothing is sent.
    await page.goto(path + '/posts/new');
    const missing = page.getByRole('alert').filter({ hasText: 'Before this can be posted:' });
    await expect(missing).toHaveCount(0);
    for (const name of ['Submit for approval', 'Next free slot', 'Post now', 'Schedule']) {
      await expect(page.getByRole('button', { name, exact: true })).toBeEnabled();
    }
    await page.getByRole('button', { name: 'Post now', exact: true }).click();
    await expect(missing).toContainText('Choose at least one channel');
    await expect(missing).toContainText('Write the post text.');
    await composerChannel(page, '#saffron-news').click();
    await expect(missing).toContainText('#saffron-news: empty text.');
    await page.locator('#composer-text').fill('Ready now');
    await expect(missing).toHaveCount(0);
    expect(await prisma.post.count({ where: { workspaceId: workspace.id } })).toBe(0);

    await composePost(page, path, 'Saffron opens at ten', ['#saffron-news']);
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page).toHaveURL(/\/posts\?status=in_review$/);
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const post = page.getByRole('article');
    await post.getByLabel(/^Date and time for .*\(Asia\/Kolkata\)$/).fill(`${day}T10:00`);
    await post.getByRole('button', { name: 'Approve & schedule' }).click();
    await expect(post.getByText('#saffron-news · scheduled')).toBeVisible();
    const saved = await prisma.post.findFirstOrThrow({ where: { workspaceId: workspace.id } });
    expect(saved.scheduledAt?.toISOString()).toBe(`${day}T04:30:00.000Z`);
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('client review stays bound to the draft revision and client group slots populate the agenda', async ({ browser, page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `review-owner-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Juniper Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  const client = await browser.newPage();
  try {
    await prisma.channel.create({
      data: { workspaceId: workspace.id, provider: 'discord', name: 'juniper-news',
        externalId: '123456789012345671', guildId: '123456789012345670' },
    });
    await page.goto(path + '/channels/organization');
    await page.getByLabel('Client group name').fill('Juniper campaign');
    await page.getByRole('button', { name: 'Create group' }).click();
    await page.getByLabel('Client group', { exact: true }).selectOption({ label: 'Juniper campaign' });
    await page.getByRole('button', { name: 'Save group' }).click();
    await expect(page.getByRole('status')).toHaveText('Channel group saved.');
    await page.getByLabel('Local time').fill('09:30');
    await page.getByRole('button', { name: 'Add posting slot' }).click();
    await expect(page.getByText('Monday 09:30')).toBeVisible();

    await composePost(page, path, 'Original Juniper announcement', ['juniper-news']);
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page).toHaveURL(/\/posts\?status=in_review$/);
    const post = page.getByRole('article');
    const requestClientReview = async () => {
      await post.getByRole('button', { name: 'Create client review link' }).click();
      const input = post.getByLabel('Shareable review link');
      await expect(input).toBeVisible();
      return input.inputValue();
    };
    const first = await requestClientReview();
    await client.goto(first);
    await expect(client.getByText('Original Juniper announcement')).toBeVisible();
    await client.getByLabel('Feedback').fill('Please mention the launch date.');
    await client.getByRole('button', { name: 'Add comment' }).click();
    await expect(client.getByText('Please mention the launch date.')).toBeVisible();
    await client.getByRole('button', { name: 'Approve revision' }).click();
    await expect(client.getByText('This revision is closed for review.')).toBeVisible();

    await page.reload();
    await expect(post.getByText('Revision 1 · Client approved')).toBeVisible();
    await post.getByRole('link', { name: 'Edit', exact: true }).click();
    await page.locator('#composer-text').fill('Juniper launches next week.');
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page).toHaveURL(/\/posts\?status=in_review$/);
    await expect(post.getByText('Revision 2', { exact: true })).toBeVisible();
    expect((await client.goto(first))?.status()).toBe(404);

    const revised = await requestClientReview();
    await client.goto(revised);
    await client.getByLabel('Feedback').fill('The revised date looks right.');
    await client.getByRole('button', { name: 'Approve revision' }).click();
    await expect(client.getByText('This revision is closed for review.')).toBeVisible();
    await page.reload();
    await expect(post.getByText('Revision 2 · Client approved')).toBeVisible();
    await post.getByRole('button', { name: 'Use next shared slot' }).click();
    await expect(post.getByText('juniper-news · scheduled')).toBeVisible();
    // The list view shows everything upcoming, whichever month the next slot falls in.
    await page.goto(path + '/calendar?view=list');
    await page.getByLabel('Client group').selectOption({ label: 'Juniper campaign' });
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page).toHaveURL(/group=/);
    await expect(page.getByRole('link', { name: /Juniper launches next week\./ })).toBeVisible();
  } finally {
    await client.close();
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('analytics distinguishes a recorded zero from unavailable metrics', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `analytics-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Analytics Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    await prisma.channel.create({
      data: {
        workspaceId: workspace.id, provider: 'telegram', externalId: '-1001723456789', name: 'Studio followers',
        metricJobs: { create: {
          bucket: new Date(), state: 'COLLECTED', snapshot: { create: { count: 0 } },
        } },
      },
    });
    await prisma.channel.create({
      data: { workspaceId: workspace.id, provider: 'slack', externalId: 'C000000001', name: 'Team chat' },
    });
    await page.getByRole('link', { name: 'Analytics', exact: true }).click();
    await expect(page.getByText('Members · 0', { exact: true })).toBeVisible();
    await expect(page.getByText('Metrics are unavailable for this provider.')).toBeVisible();
    await page.getByLabel('Date range').selectOption('7');
    await page.getByRole('button', { name: 'Apply date range' }).click();
    await expect(page).toHaveURL(/days=7/);
    await expect(page.getByText('Members · 0', { exact: true })).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('analytics lists post results and tells a zero from a number the network did not give', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `results-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Results Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    const channel = await prisma.channel.create({
      data: { workspaceId: workspace.id, provider: 'facebook', externalId: '100000000000001', name: 'Studio Page' },
    });
    const publish = (content: string, daysAgo: number, result?: object) => prisma.post.create({ data: {
      workspaceId: workspace.id, state: 'SCHEDULED',
      revisions: { create: { number: 1, content, channelIds: [channel.id] } },
      destinations: { create: {
        channelId: channel.id, revision: 1, state: 'PUBLISHED', startedAt: new Date(Date.now() - daysAgo * 86_400_000),
        externalId: `100000000000001_${randomUUID().replace(/\D/g, '')}`,
        ...(result ? { result: { create: { checkedAt: new Date(), collectedAt: new Date(), ...result } } } : {}),
      } },
    } });
    await publish('Spring opening', 1, { likes: 1234, comments: 0, shares: 6 });
    await publish('Quiet update', 2, { likes: 6, comments: null, shares: 0 });
    await publish('Older notice', 20);
    await page.goto(`${path}/analytics`);
    const cells = (name: string) => page.getByRole('row').filter({ hasText: name }).getByRole('cell');
    await expect(cells('Spring opening')).toHaveText(['1,234', '0', '6']);
    await expect(cells('Quiet update')).toHaveText(['6', '–', '0']);
    await expect(page.getByText('Not checked yet')).toBeVisible();
    await expect(page.locator('.stat-card').filter({ hasText: 'Likes' })).toContainText('1,240');
    // Views and reach appear only once a network has given them.
    await expect(page.getByRole('columnheader', { name: 'Views' })).toHaveCount(0);
    await page.getByLabel('Date range').selectOption('7');
    await page.getByRole('button', { name: 'Apply date range' }).click();
    await expect(page.getByText('Older notice')).toHaveCount(0);
    await expect(page.getByText('Spring opening')).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('the Studio reserves and returns credits and Automations queues an approved feed', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `studio-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Field Notes Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    const menu = page.getByRole('navigation', { name: 'Workspace navigation' });
    await menu.getByRole('link', { name: /AI Studio/ }).click();
    await expect(page.getByText(/^4 credits available/)).toBeVisible();
    await page.getByLabel('Copy brief or text to revise').fill('Write copy for a seasonal product release.');
    await page.getByRole('button', { name: 'Generate social copy · 4 credits' }).click();
    await expect(page.getByRole('heading', { name: 'Social copy · queued' })).toBeVisible();
    await expect(page.getByText(/^0 credits available/)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel queued generation' }).click();
    await expect(page.getByRole('heading', { name: 'Social copy · canceled' })).toBeVisible();
    await expect(page.getByText(/^4 credits available/)).toBeVisible();

    await menu.getByRole('link', { name: 'Automations', exact: true }).click();
    await addOwnFeed(page, 'Community headlines');
    await page.getByRole('button', { name: 'Start these feeds' }).click();
    await expect(page.getByRole('heading', { name: 'My feed: Community headlines' })).toBeVisible();
    await page.getByRole('button', { name: 'Run now' }).click();
    await expect(page.getByRole('list', { name: 'Recent runs' }).getByText('queued', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Pause rule' }).click();
    await expect(page.getByText('Paused', { exact: true })).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('workspace admins can create, rotate, and pause outbound webhooks', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `webhooks-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Webhook Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    await page.getByRole('link', { name: 'Automations', exact: true }).click();
    await page.getByRole('link', { name: 'Manage outbound webhooks' }).click();
    await page.getByLabel('Subscription name').fill('Editorial tracker');
    await page.getByLabel('Approved HTTPS endpoint').fill('https://hooks.example.invalid/published');
    await page.getByRole('button', { name: 'Create webhook' }).click();
    const initialSecret = page.getByLabel('Signing secret', { exact: true });
    await expect(initialSecret).toBeVisible();
    const original = await initialSecret.inputValue();
    expect(original).toMatch(/^whsec_/);
    const subscription = page.getByRole('article').filter({ hasText: 'Editorial tracker' });
    await subscription.getByRole('button', { name: 'Rotate signing secret' }).click();
    const rotatedSecret = subscription.getByLabel('Signing secret', { exact: true });
    await expect(rotatedSecret).toBeVisible();
    expect(await rotatedSecret.inputValue()).not.toBe(original);
    await subscription.getByRole('button', { name: 'Pause webhook' }).click();
    await expect(page.getByText('Webhook paused. Queued deliveries were skipped.')).toBeVisible();
    await expect(subscription.getByRole('button', { name: 'Enable webhook' })).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('Studio uploads an MP4 and queues clipping and transcription', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `video-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Video Studio Fixture');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: /AI Studio/ }).click();
    await page.getByLabel('MP4 video up to 20 MiB').setInputFiles({
      name: 'Studio source.mp4', mimeType: 'video/mp4',
      buffer: Buffer.from('000000186674797069736f6d0000020069736f6d6d703431', 'hex'),
    });
    await page.getByRole('button', { name: 'Upload video' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Studio source.mp4' })
      .getByRole('link', { name: 'Download video' })).toBeVisible();
    const clip = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Clip video' }) });
    await clip.getByLabel('Source video').selectOption({ label: 'Studio source.mp4' });
    await clip.getByLabel('Duration in seconds').fill('2');
    await clip.getByRole('button', { name: 'Create clip' }).click();
    await expect(page.getByRole('heading', { name: 'Clip · queued' })).toBeVisible();
    await expect(page.getByText(/^4 credits available/)).toBeVisible();
    const transcript = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Transcribe audio' }) });
    await transcript.getByLabel('Source video').selectOption({ label: 'Studio source.mp4' });
    await transcript.getByRole('button', { name: 'Start transcription · 4 credits' }).click();
    await expect(page.getByRole('heading', { name: 'Transcript · queued' })).toBeVisible();
    await expect(page.getByText(/^0 credits available/)).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('an admin can configure reviewed RSS publishing and share the approved follow-up preview', async ({ browser, page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `publishing-rules-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Riverside Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  const client = await browser.newPage();
  try {
    await prisma.channel.create({ data: {
      workspaceId: workspace.id, provider: 'discord', name: 'riverside-news',
      externalId: '123456789012345671', guildId: '123456789012345670',
    } });
    await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Automations', exact: true }).click();
    await addOwnFeed(page, 'Reviewed studio news');
    await page.getByRole('checkbox', { name: 'riverside-news (discord)' }).check();
    await page.getByRole('checkbox', { name: /schedule it automatically in the channels. next free posting slot/ }).check();
    await page.getByRole('button', { name: 'Start these feeds' }).click();
    const rule = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'My feed: Reviewed studio news' }) });
    await expect(rule.getByText('Approved posts are scheduled automatically in the next free slot', { exact: true })).toBeVisible();
    await expect(rule.getByText('Channels: riverside-news', { exact: true })).toBeVisible();

    // A follow-up comment is a thread item in the composer.
    await composePost(page, path, 'Riverside workshop registration is open.', ['riverside-news']);
    await page.getByRole('button', { name: '+ Add thread item' }).click();
    await page.getByLabel('Item 1', { exact: true }).fill('Bring a notebook to the first session.');
    await page.getByLabel('Wait', { exact: true }).fill('10');
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page).toHaveURL(/\/posts\?status=in_review$/);
    const draft = page.getByRole('article');
    await draft.getByText('Thread · 1 item', { exact: true }).click();
    await expect(draft.getByText('after 10 min', { exact: true })).toBeVisible();
    await draft.getByRole('button', { name: 'Create client review link' }).click();
    const reviewLink = draft.getByLabel('Shareable review link');
    await expect(reviewLink).toBeVisible();
    await client.goto(await reviewLink.inputValue());
    await expect(client.getByText('Bring a notebook to the first session.')).toBeVisible();
    await expect(client.getByText('Follow-up 1 · 10 minutes after publication', { exact: true })).toBeVisible();
  } finally {
    await client.close();
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('workspace admins can issue a scoped API key and revoke it', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `api-key-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Key Management Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    await page.getByRole('link', { name: 'Team settings', exact: true }).click();
    await page.getByRole('link', { name: 'Manage API keys' }).click();
    await page.getByLabel('Key name').fill('Reporting integration');
    await page.getByLabel('Read posts and destination results').check();
    await page.getByRole('button', { name: 'Create API key' }).click();
    const token = page.getByLabel('New API key', { exact: true });
    await expect(token).toBeVisible();
    expect(await token.inputValue()).toMatch(/^cdk_[A-Za-z0-9_-]{43}$/);
    await page.reload();
    await expect(token).toHaveCount(0);
    const key = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Reporting integration' }) });
    await expect(key.getByText(/posts:read/)).toBeVisible();
    await key.getByRole('button', { name: 'Revoke Reporting integration' }).click();
    await expect(key.getByText(/Revoked · Expires/)).toBeVisible();
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});

test('pricing and billing show configured limits only to the appropriate audience', async ({ browser, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('link', { name: 'View plans' }).click();
  await expect(page.getByRole('heading', { name: 'Simple plans for every team' })).toBeVisible();
  for (const plan of ['Free', 'Creator', 'Team', 'Agency']) {
    await expect(page.getByRole('heading', { name: plan, exact: true })).toBeVisible();
  }

  const run = randomUUID();
  const viewer = `billing-viewer-${run}@example.invalid`;
  await signIn(page, `billing-owner-${run}@example.invalid`);
  const workspace = await createWorkspace(page, 'Billing Studio');
  const menu = page.getByRole('navigation', { name: 'Workspace navigation' });
  await menu.getByRole('link', { name: 'Usage and billing' }).click();
  await expect(page.getByRole('heading', { name: 'Plan and billing' })).toBeVisible();
  // The test server is self-hosted (APP_MODE is not "hosted"), so no plan limits apply.
  await expect(page.getByRole('heading', { name: 'No plan limits' })).toBeVisible();
  await expect(page.getByText(/^\d+ credits available\./)).toBeVisible();

  await menu.getByRole('link', { name: 'Team settings' }).click();
  await page.getByLabel('Email address').fill(viewer);
  await page.getByLabel('Workspace role').selectOption('VIEWER');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByRole('status')).toHaveText('Invitation sent.');

  const invited = await browser.newPage();
  try {
    await signIn(invited, viewer);
    await invited.getByRole('button', { name: 'Accept invitation' }).click();
    await expect(invited).toHaveURL(workspace);
    await expect(invited.getByRole('link', { name: 'Usage and billing' })).toHaveCount(0);
    const denied = await invited.goto(workspace + '/billing');
    expect(denied?.status()).toBe(404);
  } finally {
    await invited.close();
  }
});

test('the public landing and workspace navigation fit desktop and mobile', async ({ page }) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Plan, approve and publish every social post from one calendar' })).toBeVisible();
    await expect(page.getByRole('list', { name: 'Sample campaign agenda' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  await signIn(page, `navigation-${randomUUID()}@example.invalid`);
  await createWorkspace(page, 'Fieldwork Studio');
  const menu = page.getByRole('navigation', { name: 'Workspace navigation' });
  await expect(menu.getByRole('link', { name: 'Overview' })).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'Calendar' }).click();
  await expect(menu.getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('landing channel setup survives sign-in and opens Channels in a new workspace', async ({ page }) => {
  const email = `connect-${randomUUID()}@example.invalid`;
  await page.goto('/');
  await page.getByRole('link', { name: 'Connect your channels' }).click();
  await expect(page).toHaveURL('/login?intent=channels');
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  const message = await capturedMail(email, 'Confirm your email to sign in to Superstar');
  const link = message?.text.match(/https?:\/\/\S+/)?.[0];
  if (!link) throw new Error('Sign-in email has no callback URL');
  await page.goto(link);
  // The email link opens a confirm page (so email scanners cannot use the one-time link up); press its button.
  await expect(page.getByRole('heading', { name: 'Confirm sign-in' })).toBeVisible();
  await page.getByRole('button', { name: 'Sign in to Superstar' }).click();
  await expect(page).toHaveURL('/app?intent=channels');
  await page.getByLabel('Workspace name').fill('Channel Setup Studio');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Channels', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/app\/[^/]+\/channels$/);
});

test('Facebook and Instagram connections select accounts, reject replay and isolate workspaces', async ({ page }) => {
  const { prisma, metaAccountChoices, saveMetaAccounts, WorkspaceAccessError } =
    await import('../../packages/data/dist/index.js');
  const email = `meta-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Meta Connections');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  const owner = await prisma.user.findUniqueOrThrow({ where: { email } });
  const outsider = await prisma.user.create({ data: { email: `outside-meta-${randomUUID()}@example.invalid` } });
  let callbackUrl = '';
  await page.route(/^https:\/\/www\.facebook\.com\/v[0-9]+\.0\/dialog\/oauth\?/, async (route) => {
    const url = new URL(route.request().url());
    const callback = new URL(url.searchParams.get('redirect_uri')!);
    callback.searchParams.set('state', url.searchParams.get('state')!);
    callback.searchParams.set('code', 'fixture-meta-code');
    callbackUrl = callback.href;
    await route.fulfill({ status: 303, headers: { Location: callback.href }, body: '' });
  });
  try {
    for (const [kind, name] of [['Pages', 'Fieldwork Page'], ['Instagram', 'fieldwork.studio']]) {
      await page.goto(path + '/channels');
      await page.getByRole('button', { name: 'Continue with Facebook for ' + kind, exact: true }).click();
      await expect(page.getByRole('button', { name: 'Connect selected accounts' })).toBeVisible();
      const selection = new URL(page.url()).searchParams.get('selection')!;
      await expect(metaAccountChoices(outsider.id, workspace.slug, selection)).rejects.toBeInstanceOf(WorkspaceAccessError);
      await expect(metaAccountChoices(owner.id, 'wrong-workspace', selection)).rejects.toBeInstanceOf(WorkspaceAccessError);
      expect(await page.content()).not.toContain('fixture-page-token');
      if (kind === 'Pages') {
        // Found through the Business portfolio, not the dialog; a listing without a Page token is shown but disabled.
        await expect(page.getByLabel('Portfolio Page', { exact: true })).toBeEnabled();
        await expect(page.getByText('Client Page Without Role')).toBeVisible();
        await expect(page.getByLabel(name, { exact: true })).toBeEnabled();
      }
      await page.getByLabel(name, { exact: true }).check();
      await page.getByRole('button', { name: 'Connect selected accounts' }).click();
      await expect(page.getByRole('status')).toHaveText('Channel connected.');
      const provider = kind === 'Pages' ? 'facebook' : 'instagram';
      const channel = await prisma.channel.findFirstOrThrow({ where: { workspaceId: workspace.id, provider }, include: { credential: true } });
      await composePost(page, path, `Destination selection for ${name}`, [name]);
      expect(channel.credential!.accessToken).toMatch(/^v1\./);
      expect(channel.credential!.accessToken).not.toContain('fixture-page-token');
      await expect(saveMetaAccounts(owner.id, workspace.slug, selection, [channel.externalId])).rejects.toBeInstanceOf(WorkspaceAccessError);
      await page.goto(callbackUrl);
      await expect(page).toHaveURL('/app?status=oauth-invalid');
      await page.goto(path + '/channels');
      await page.getByRole('button', { name: 'Disconnect ' + name, exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('Account disconnected from this workspace.');
      expect(await prisma.providerCredential.count({ where: { channelId: channel.id } })).toBe(0);
    }
    expect(await prisma.channel.count({ where: { workspaceId: workspace.id } })).toBe(2);
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.deleteMany({ where: { id: { in: [owner.id, outsider.id] } } });
    await prisma.$disconnect();
  }
});

test('a client connect link lets someone without a Superstar account connect Facebook Pages, until revoked', async ({ browser, page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `connect-link-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Agency Clients');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  const visitor = await browser.newContext();
  try {
    await page.goto(path + '/channels');
    await page.getByLabel('Network', { exact: true }).selectOption('facebook');
    await page.getByLabel('Client name (optional, shown to the client)').fill('Fieldwork Client');
    await page.getByRole('button', { name: 'Create connect link' }).click();
    await expect(page.getByRole('status')).toHaveText('Connect link created. Copy it below and send it to your client.');
    const link = await page.getByLabel('Connect link for Facebook Pages · Fieldwork Client').inputValue();
    // The client has no Superstar session: a separate browser context with no cookies.
    const target = new URL(new URL(link).pathname, page.url()).href;
    const client = await visitor.newPage();
    await client.route(/^https:\/\/www\.facebook\.com\/v[0-9]+\.0\/dialog\/oauth\?/, async (route) => {
      const url = new URL(route.request().url());
      const callback = new URL(url.searchParams.get('redirect_uri')!);
      callback.searchParams.set('state', url.searchParams.get('state')!);
      callback.searchParams.set('code', 'fixture-meta-code');
      await route.fulfill({ status: 303, headers: { Location: callback.href }, body: '' });
    });
    await client.goto(target);
    await expect(client.getByRole('heading', { name: 'Connect your Facebook Pages to Agency Clients' })).toBeVisible();
    await client.getByRole('button', { name: 'Continue to Facebook' }).click();
    await expect(client).toHaveURL(/\/connect\/select\?selection=/);
    expect(await client.content()).not.toContain('fixture-page-token');
    await client.getByLabel('Fieldwork Page', { exact: true }).check();
    await client.getByRole('button', { name: 'Connect selected accounts' }).click();
    await expect(client.getByRole('heading', { name: 'You\'re connected' })).toBeVisible();
    const channel = await prisma.channel.findFirstOrThrow({ where: { workspaceId: workspace.id, provider: 'facebook' }, include: { credential: true } });
    expect(channel.name).toBe('Fieldwork Page');
    expect(channel.credential!.accessToken).toMatch(/^v1\./);
    // The agency revokes the link; it stops working for the client.
    await page.goto(path + '/channels');
    await page.getByRole('button', { name: 'Revoke' }).click();
    await expect(page.getByRole('status')).toHaveText('Connect link revoked. It no longer works.');
    await client.goto(target);
    await expect(client.getByRole('heading', { name: 'This link is no longer valid' })).toBeVisible();
  } finally {
    await visitor.close();
    const owner = await prisma.user.findUnique({ where: { email } });
    await prisma.workspace.delete({ where: { id: workspace.id } });
    if (owner) await prisma.user.delete({ where: { id: owner.id } });
    await prisma.$disconnect();
  }
});

test('a reminder channel can be added for a Facebook profile and shows on the Reminders page', async ({ page }) => {
  await signIn(page, `reminder-${randomUUID()}@example.invalid`);
  const base = await createWorkspace(page, 'Reminder Studio');
  await page.goto(base + '/channels');
  const card = page.locator('#reminder-channel');
  await expect(card.getByLabel('Where it gets posted')).toHaveValue('facebook-profile');
  await card.getByLabel('Name').fill('Reshma Patel profile');
  await card.getByRole('button', { name: 'Add reminder channel' }).click();
  await expect(page.getByRole('status')).toContainText('Reminder channel added, and a reminder setup email has been sent to the recipient');
  const channel = page.locator('.channel-card', { hasText: 'Reshma Patel profile' });
  await expect(channel).toContainText('Facebook profile · reminder');
  await expect(channel).toContainText(/Emails reminder-.*@example\.invalid/);

  await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('link', { name: 'Reminders' }).click();
  await expect(page.getByRole('heading', { name: 'Reminders', exact: true })).toBeVisible();
  await expect(page.getByText('No reminders yet.')).toBeVisible();

  await page.goto(base + '/channels');
  await channel.getByRole('button', { name: 'Remove Reshma Patel profile' }).click();
  await expect(page.getByRole('status')).toContainText('Reminder channel removed');
  await expect(page.locator('.channel-card', { hasText: 'Reshma Patel profile' })).toHaveCount(0);
});
test('an emailed link meant for someone else asks to switch accounts instead of opening under the signed-in one', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const other = await prisma.user.create({ data: { email: `linked-${randomUUID()}@example.invalid` } });
  try {
    const email = `signed-in-${randomUUID()}@example.invalid`;
    await signIn(page, email);
    await page.goto(`/login/for?user=${other.id}&next=${encodeURIComponent('/app/some-workspace/reminders')}`);
    await expect(page.getByRole('heading', { name: 'This link is for another account' })).toBeVisible();
    await expect(page.getByText(email).first()).toBeVisible();
    await expect(page.getByText(other.email)).toHaveCount(0);
    await page.getByRole('button', { name: /^Sign out and sign in as li/ }).click();
    await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
    // Signed out for real: the app area now asks to sign in.
    await page.goto('/app');
    await expect(page).toHaveURL(/\/login/);
  } finally {
    await prisma.user.delete({ where: { id: other.id } });
    await prisma.$disconnect();
  }
});
test('Instagram Login connects a Business account without a Facebook Page',async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `instagram-direct-${randomUUID()}@example.invalid`;
  await signIn(page, email);
  const path = await createWorkspace(page, 'Instagram Direct Studio');
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').at(-1) } });
  try {
    await page.route(/^https:\/\/www\.instagram\.com\/oauth\/authorize\?/, async (route) => {
      const authorization = new URL(route.request().url());
      expect(authorization.searchParams.get('client_id')).toBe('987654321');
      expect(authorization.searchParams.get('scope')).toBe('instagram_business_basic,instagram_business_content_publish');
      expect(authorization.searchParams.get('force_reauth')).toBe('true');
      const callback = new URL(authorization.searchParams.get('redirect_uri')!);
      expect(callback.pathname).toBe('/api/connect/instagram-direct');
      callback.searchParams.set('state', authorization.searchParams.get('state')!);
      callback.searchParams.set('code', 'fixture-instagram-code#_');
      await route.fulfill({ status: 303, headers: { Location: callback.href }, body: '' });
    });
    await page.goto(path + '/channels');
    await page.getByRole('button', { name: 'Authorize or reconnect Instagram (no Facebook Page)' }).click();
    await expect(page.getByRole('status')).toHaveText('Channel connected.');
    const channel = await prisma.channel.findFirstOrThrow({ where: { workspaceId: workspace.id, provider: 'instagram-direct' }, include: { credential: true } });
    expect(channel.externalId).toBe('17841400000000001');
    expect(channel.name).toBe('@direct.studio');
    expect(channel.credential?.accessToken).not.toContain('fixture-ig-long');
    expect(channel.credential!.accessExpiresAt.getTime()).toBeGreaterThan(Date.now() + 50 * 86_400_000);
    await expect(page.locator('.channel-card', { hasText: '@direct.studio' })).toContainText('Authorized');
  } finally {
    await prisma.workspace.delete({ where: { id: workspace.id } });
    await prisma.user.delete({ where: { email } });
    await prisma.$disconnect();
  }
});
test('an owner can delete a workspace after typing its name', async ({ page }) => {
  const owner = `deleter-${randomUUID()}@example.invalid`;
  await signIn(page, owner);
  const path = await createWorkspace(page, 'Short Lived Studio');
  await page.goto(path + '/settings');
  const danger = page.locator('#delete-workspace');
  await danger.getByLabel('Type the workspace name to confirm').fill('Wrong name');
  await danger.getByRole('button', { name: 'Delete this workspace' }).click();
  await expect(page.locator('#delete-workspace').getByRole('alert')).toContainText('did not match');
  await page.locator('#delete-workspace').getByLabel('Type the workspace name to confirm').fill('Short Lived Studio');
  await page.locator('#delete-workspace').getByRole('button', { name: 'Delete this workspace' }).click();
  await expect(page.getByText('The workspace and everything in it were deleted.')).toBeVisible();
  const gone = await page.goto(path);
  expect(gone?.status()).toBe(404);
});

test('a person can delete their account with the workspaces only they own, and leaves the others', async ({ page }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `leaver-${randomUUID()}@example.invalid`;
  const other = await prisma.user.create({ data: { email: `stays-${randomUUID()}@example.invalid`, emailVerified: new Date() } });
  const shared = await prisma.workspace.create({ data: { name: 'Shared Studio', slug: 'shared-' + randomUUID(), timeZone: 'UTC', memberships: { create: { userId: other.id, role: 'OWNER' } } } });
  try {
    await signIn(page, email);
    const path = await createWorkspace(page, 'Only Mine Studio');
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.membership.create({ data: { userId: user.id, workspaceId: shared.id, role: 'EDITOR' } });
    await page.goto('/app');
    const zone = page.locator('#delete-account');
    await expect(zone.getByRole('listitem')).toHaveText(['Only Mine Studio']);
    await zone.getByLabel('Type your email address to confirm').fill('someone-else@example.invalid');
    await zone.getByRole('button', { name: 'Delete my account' }).click();
    await expect(zone.getByRole('alert')).toContainText('Nothing was deleted');

    // A plan that still renews blocks the whole deletion.
    const mine = await prisma.workspace.findUniqueOrThrow({ where: { slug: path.split('/').pop()! } });
    await prisma.billingAccount.create({ data: { workspaceId: mine.id, status: 'active', stripeCustomerId: 'cus_' + randomUUID() } });
    await zone.getByLabel('Type your email address to confirm').fill(email);
    await zone.getByRole('button', { name: 'Delete my account' }).click();
    await expect(zone.getByRole('alert')).toContainText('still has a paid plan');
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    await prisma.billingAccount.delete({ where: { workspaceId: mine.id } });

    await zone.getByLabel('Type your email address to confirm').fill(email.toUpperCase());
    await zone.getByRole('button', { name: 'Delete my account' }).click();
    await expect(page.getByText('Your account was deleted.')).toBeVisible();
    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(await prisma.workspace.count({ where: { id: mine.id } })).toBe(0);
    expect(await prisma.membership.findMany({ where: { workspaceId: shared.id }, select: { userId: true } })).toEqual([{ userId: other.id }]);
    await page.goto('/app');
    await expect(page).toHaveURL(/\/login/);
  } finally {
    await prisma.workspace.deleteMany({ where: { id: shared.id } });
    await prisma.user.deleteMany({ where: { OR: [{ id: other.id }, { email }] } });
  }
});

test('the iPhone app offers no Google sign-in, while Android and the website do', async ({ browser }) => {
  for (const platform of ['ios', 'android', null]) {
    const context = await browser.newContext();
    if (platform) {
      await context.addInitScript((name) => {
        Object.assign(window, { Capacitor: { isNativePlatform: () => true, getPlatform: () => name, Plugins: {} } });
      }, platform);
    }
    const page = await context.newPage();
    for (const [path, label] of [['/login', 'Sign in with Google'], ['/signup', 'Sign up with Google']] as const) {
      await page.goto(path);
      const google = page.getByRole('button', { name: label });
      await expect(google).toHaveCount(platform === 'ios' ? 0 : 1);
    }
    await page.goto('/login');
    await expect(page.getByText('Joined with Google?')).toBeVisible({ visible: platform === 'ios' });
    await context.close();
  }
});

test('Sign in with Google finishes in the browser, on the website and for the mobile app', async ({ browser, request }) => {
  const { prisma } = await import('../../packages/data/dist/index.js');
  const email = `google-${randomUUID()}@example.invalid`;
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  // The installed app opens these addresses itself, so Google must never return to one of them.
  const manifest = await readFile('mobile/android/app/src/main/AndroidManifest.xml', 'utf8');
  const claimed = [...manifest.matchAll(/android:pathPrefix="([^"]+)"/g)].map((match) => match[1]!);
  expect(claimed).toContain('/api/auth/');
  try {
    for (const start of ['/login', `/login/app?challenge=${challenge}`]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      let returnedTo = '';
      await page.route('https://accounts.google.com/**', async (route) => {
        const back = new URL(new URL(route.request().url()).searchParams.get('redirect_uri')!);
        returnedTo = back.pathname;
        back.searchParams.set('code', 'signin-' + email);
        await route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back.href)})</script>` });
      });
      await page.goto(start);
      // The app's page presses its own button.
      if (start === '/login') await page.getByRole('button', { name: 'Sign in with Google' }).click();
      if (start === '/login') {
        await expect(page.getByRole('heading', { name: 'Your workspaces' })).toBeVisible();
      } else {
        await expect(page.getByRole('heading', { name: "You're signed in" })).toBeVisible();
        const link = await page.locator('#open').getAttribute('href');
        const code = new URL(link!).searchParams.get('code');
        await page.goto(`/login/app/exchange?code=${code}&verifier=${verifier}`);
        await expect(page.getByRole('heading', { name: 'Your workspaces' })).toBeVisible();
      }
      expect(claimed.filter((prefix) => returnedTo.startsWith(prefix))).toEqual([]);
      await context.close();
    }
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    // Without the cookies of the browser that started it, the sign-in is still refused.
    const stolen = await request.get('/login/google/return?code=signin-' + email);
    expect(await stolen.text()).toContain('/login/error');
  } finally {
    await prisma.user.deleteMany({ where: { email } });
  }
});

test('sign-in emails to one address are rate limited without revealing it', async ({ page }) => {
  const email = `flood-${randomUUID()}@example.invalid`;
  for (let attempt = 0; attempt < 7; attempt += 1) {
    await page.goto('/login');
    await page.locator('#email').fill(email);
    await page.getByRole('button', { name: 'Send sign-in link' }).click();
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  }
  const mailFile = process.env.CADENCEDESK_E2E_MAIL_FILE;
  if (!mailFile) throw new Error('Missing email capture file');
  const sent = (await readFile(mailFile, 'utf8')).trim().split('\n')
    .map((line) => JSON.parse(line) as CapturedEmail).filter((message) => [message.to].flat().includes(email));
  expect(sent.length).toBe(5);
});

test('customers outside India see and pay dollar prices, customers in India rupees', async ({ browser }) => {
  const baseURL = process.env.CADENCEDESK_E2E_HOSTED_URL;
  const abroad = await browser.newContext({ baseURL, timezoneId: 'America/New_York' });
  const india = await browser.newContext({ baseURL, timezoneId: 'Asia/Kolkata' });
  try {
    const indian = await india.newPage();
    await indian.goto('/pricing');
    const teamInr = indian.getByRole('region', { name: 'Team', exact: true });
    await expect(teamInr.getByText('₹2,500', { exact: true })).toBeVisible();
    await expect(teamInr.getByText('$35', { exact: true })).toBeHidden();

    const page = await abroad.newPage();
    await page.route('https://rzp.example.invalid/**', (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Razorpay</h1>' }));
    await page.goto('/pricing');
    const team = page.getByRole('region', { name: 'Team', exact: true });
    await expect(team.getByText('$35', { exact: true })).toBeVisible();
    await expect(team.getByText('₹2,500', { exact: true })).toBeHidden();
    // Visitors can switch, for example someone in India whose device is on another time zone.
    await page.getByRole('button', { name: 'Show rupees' }).click();
    await expect(team.getByText('₹2,500', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Show US dollars' }).click();
    await expect(team.getByText('$35', { exact: true })).toBeVisible();

    await signIn(page, `dollar-owner-${randomUUID()}@example.invalid`);
    const workspace = await createWorkspace(page, 'Dollar Studio');
    await page.goto(workspace + '/billing?plan=team');
    await page.getByRole('button', { name: 'Pay $35 and start Team' }).click();
    await page.waitForURL('https://rzp.example.invalid/subscribe/plan_TeamUsd');

    // $3 with no GST, in cents.
    await page.goto(workspace + '/billing');
    await page.getByRole('button', { name: 'Buy 100 credits' }).click();
    await page.waitForURL('https://rzp.example.invalid/pay/USD/300');

    // Back in rupees: ₹199 + 18% GST = ₹235, in paise.
    await page.goto(workspace + '/billing');
    await page.getByRole('button', { name: 'Pay in rupees' }).click();
    await expect(page.getByRole('button', { name: 'Subscribe for ₹2,950/mo' })).toBeVisible();
    await page.getByRole('button', { name: 'Buy 100 credits' }).click();
    await page.waitForURL('https://rzp.example.invalid/pay/INR/23500');
  } finally {
    await abroad.close();
    await india.close();
  }
});
