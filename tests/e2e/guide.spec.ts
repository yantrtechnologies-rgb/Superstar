import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { guideTopics } from '../../apps/web/app/guide/topics';

const images = JSON.parse(readFileSync('apps/web/app/guide/images.json', 'utf8')) as Record<string, number[]>;

test('the user guide opens from the homepage and every topic, picture and internal link works', async ({ page, request }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'See how it works' }).click();
  await expect(page.getByRole('heading', { name: 'User guide', level: 1 })).toBeVisible();
  for (const { title } of guideTopics) await expect(page.getByRole('link', { name: title })).toBeVisible();

  const links = new Set<string>();
  for (const topic of guideTopics) {
    const response = await page.goto(`/guide/${topic.slug}`);
    expect(response?.status(), topic.slug).toBe(200);
    await expect(page.getByRole('heading', { name: topic.title, level: 1 })).toBeVisible();
    for (const section of topic.sections) {
      await expect(page.locator(`section#${section.id}`)).toHaveCount(1);
      if (section.image) expect(Object.keys(images)).toContain(section.image);
    }
    for (const href of await page.locator('article a[href^="/"]').evaluateAll((all) => all.map((a) => a.getAttribute('href')!))) links.add(href);
  }
  for (const href of links) {
    const response = await request.get(href);
    expect(response.status(), href).toBe(200);
    const anchor = href.split('#')[1];
    if (anchor) expect(await response.text(), href).toContain(`id="${anchor}"`);
  }
  for (const image of Object.keys(images)) expect((await request.head(`/guide/${image}.webp`)).status(), image).toBe(200);
  expect((await request.get('/guide/no-such-topic')).status()).toBe(404);
});

test('guide pictures can be enlarged, pages fit a phone, and the app shows nothing about buying', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/guide/create-a-post');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: /^Enlarge picture/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.goto('/guide');
  await expect(page.getByRole('link', { name: 'Plans and AI credits' })).toBeVisible();
  await page.evaluate(() => { document.documentElement.dataset.nativeApp = 'android'; });
  await expect(page.getByRole('link', { name: 'Plans and AI credits' })).toBeHidden();
});

test('the website links to both app stores, and the phone apps do not show those links', async ({ page }) => {
  await page.goto('/');
  const links = page.getByRole('list', { name: 'Get the phone app' });
  await expect(links).toHaveCount(2); // under the main heading and in the footer
  await expect(links.first().getByRole('link', { name: /App Store/ })).toHaveAttribute('href', 'https://apps.apple.com/app/id6851713675');
  await expect(links.first().getByRole('link', { name: /Google Play/ })).toHaveAttribute('href', /id=in\.xolnet\.superstar$/);
  await expect(links.first()).toBeVisible();

  await page.evaluate(() => document.documentElement.setAttribute('data-native-app', 'ios'));
  await expect(page.locator('.store-links').first()).toBeHidden();
  await expect(page.locator('.store-links').last()).toBeHidden();
});
