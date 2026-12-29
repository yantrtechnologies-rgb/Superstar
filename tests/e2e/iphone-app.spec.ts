import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const appAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';

async function emailedLink(email: string) {
  const lines = (await readFile(process.env.CADENCEDESK_E2E_MAIL_FILE!, 'utf8')).trim().split('\n');
  const message = lines.map((line) => JSON.parse(line) as { to: string | string[]; text: string }).findLast(({ to }) => [to].flat().includes(email));
  return message!.text.match(/https?:\/\/\S+/)![0];
}

test('in the iPhone app, signing in, connecting a channel and signing out never load an address outside /app', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ userAgent: appAgent });
  await context.addInitScript(() => {
    const listeners: Record<string, (data: unknown) => void> = {};
    Object.assign(window, {
      openedWith: (url: string) => listeners.appUrlOpen!({ url }),
      Capacitor: {
        isNativePlatform: () => true,
        getPlatform: () => 'ios',
        Plugins: { App: { addListener: (event: string, handler: (data: unknown) => void) => { listeners[event] = handler; return { remove() {} }; } } },
      },
    });
  });
  const page = await context.newPage();
  // The app opens every full page load whose address does not begin with its start address in Safari.
  const openedInSafari: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame() && !request.url().startsWith(baseURL + '/app')) openedInSafari.push(request.url());
  });
  /** Hands the app a link, as iOS does. */
  const openLink = async (url: string) => {
    await page.waitForLoadState('networkidle');
    await page.evaluate((link) => (window as unknown as { openedWith: (url: string) => void }).openedWith(link), url);
  };

  await page.goto('/app');
  await expect(page).toHaveURL(baseURL + '/app-ios/login');
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();

  // Every address reached without a page load must also survive a reload.
  await page.goto('/app-ios/signup');
  await page.getByRole('link', { name: 'Sign in', exact: true }).first().click();
  await expect(page).toHaveURL(baseURL + '/app-ios/login');
  const email = `iphone-${randomUUID()}@example.invalid`;
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  await expect(page).toHaveURL(/\/app-ios\/login\/check-email/);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();

  // The emailed link opens in the app.
  await openLink(await emailedLink(email));
  await expect(page.getByRole('heading', { name: 'Confirm sign-in' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Sign in to Superstar' }).click();
  await expect(page.getByRole('heading', { name: 'Your workspaces' })).toBeVisible();
  await expect(page).toHaveURL(baseURL + '/app');

  // A network's sign-in finished in the browser and returns to the app.
  await openLink('in.xolnet.superstar://auth?connect=' + encodeURIComponent('/api/connect/linkedin?code=x&state=not-a-real-state'));
  await expect(page).toHaveURL(baseURL + '/app?status=oauth-invalid');

  await page.getByRole('button', { name: 'Sign out' }).first().click();
  await expect(page).toHaveURL(/\/app-ios(\/|$)/);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  expect(openedInSafari).toEqual([]);
  await context.close();
});

test('browsers keep the normal sign-in address', async ({ browser, baseURL }) => {
  for (const userAgent of [
    appAgent.replace('Mobile/15E148', 'Version/18.7 Mobile/15E148 Safari/604.1'),
    'Mozilla/5.0 (Linux; Android 16; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36',
  ]) {
    const context = await browser.newContext({ userAgent });
    const page = await context.newPage();
    await page.goto('/app');
    await expect(page).toHaveURL(baseURL + '/login');
    await context.close();
  }
});
