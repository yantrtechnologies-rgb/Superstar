import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

const texts = (language: string) => JSON.parse(readFileSync(`apps/web/messages/${language}.json`, 'utf8')) as Record<string, string>;

test('the language can be changed on the website, is remembered, and Arabic reads right to left', async ({ page }) => {
  await page.goto('/pricing');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByLabel('Display language').selectOption('es');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts('es')['Simple plans for every team']!);
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');

  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts('es')['Sign in to Superstar']!);

  await page.locator('#login-language').selectOption('ar');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(texts('ar')['Sign in to Superstar']!);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/', '/pricing', '/login', '/signup', '/contact']) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
  }

  await page.locator('#footer-language').selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('a visitor is offered their own language once', async ({ browser, baseURL }) => {
  // A phone set to English, in India: the country decides.
  const india = await browser.newContext({ baseURL, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  const page = await india.newPage();
  await page.goto('/');
  const offer = page.getByRole('complementary', { name: 'Language' });
  await offer.getByRole('button', { name: 'हिन्दी में देखें' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(offer).toHaveCount(0);
  await india.close();

  // The browser's own language comes first. Keeping English is remembered.
  const japanese = await browser.newContext({ baseURL, locale: 'ja-JP', timezoneId: 'America/New_York' });
  const other = await japanese.newPage();
  await other.goto('/');
  await other.getByRole('complementary', { name: 'Language' }).getByRole('button', { name: 'English' }).click();
  await expect(other.getByRole('complementary', { name: 'Language' })).toHaveCount(0);
  await other.reload();
  await expect(other.locator('html')).toHaveAttribute('lang', 'en');
  await expect(other.getByRole('complementary', { name: 'Language' })).toHaveCount(0);
  await japanese.close();
});

test('every workspace page opens and fits a phone in every language', async ({ page }) => {
  test.setTimeout(240_000);
  const email = `languages-${randomUUID()}@example.invalid`;
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.getByRole('button', { name: 'Send sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  const mails = (await readFile(process.env.CADENCEDESK_E2E_MAIL_FILE!, 'utf8')).trim().split('\n').map((line) => JSON.parse(line) as { to: string | string[]; text: string });
  await page.goto(mails.findLast(({ to }) => [to].flat().includes(email))!.text.match(/https?:\/\/\S+/)![0]);
  await page.getByRole('button', { name: 'Sign in to Superstar' }).click();
  await page.getByLabel('Workspace name').fill('Languages');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Languages', exact: true })).toBeVisible();
  const path = new URL(page.url()).pathname;
  await page.setViewportSize({ width: 390, height: 844 });

  const pages = ['/app', ...['', '/posts', '/posts/new', '/calendar', '/channels', '/channels/organization', '/media', '/inbox', '/analytics', '/studio', '/automations',
    '/automations/webhooks', '/reminders', '/billing', '/settings', '/settings/content', '/settings/api-keys', '/settings/developer'].map((part) => path + part)];
  const problems: string[] = [];
  for (const language of ['hi', 'es', 'fr', 'de', 'pt', 'id', 'ja', 'ar']) {
    await page.goto('/app');
    await page.locator('#account-language').selectOption(language);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    for (const address of pages) {
      const response = await page.goto(address);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      const unfilled = (await page.locator('body').innerText()).match(/\{\w+\}|<\/?(a|strong|span)>/);
      if (response?.status() !== 200 || width > 390 || unfilled) problems.push(`${language} ${address}: HTTP ${response?.status()}, ${width} px wide${unfilled ? `, shows ${unfilled[0]}` : ''}`);
    }
  }
  expect(problems).toEqual([]);
});
