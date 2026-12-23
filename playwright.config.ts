import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const baseURL = 'http://127.0.0.1:3930';
// The same app as the paid, hosted service, with rupee and dollar plans and a stand-in for Razorpay.
const hostedURL = 'http://127.0.0.1:3932';

/**
 * The generated Prisma query engine in pnpm's store. `next start` run from the repository root doesn't find it on its
 * own ("could not locate the Query Engine"), so the test server is told where it is.
 */
function prismaEngine() {
  const store = join(process.cwd(), 'node_modules', '.pnpm');
  if (!existsSync(store)) return undefined;
  for (const folder of readdirSync(store).filter((name) => name.startsWith('@prisma+client@'))) {
    const client = join(store, folder, 'node_modules', '.prisma', 'client');
    if (!existsSync(client)) continue;
    const engine = readdirSync(client).find((name) => name.startsWith('libquery_engine-') && name.endsWith('.node'));
    if (engine) return join(client, engine);
  }
  return undefined;
}
const engine = prismaEngine();
const mailFile = process.env.CADENCEDESK_E2E_MAIL_FILE ?? join(tmpdir(), `cadencedesk-mail-${randomUUID()}.jsonl`);
process.env.CADENCEDESK_E2E_MAIL_FILE = mailFile;
process.env.CADENCEDESK_E2E_HOSTED_URL = hostedURL;

// Passed on explicitly so the test servers reach the same database and Redis as the tests themselves.
const sharedEnv = {
  ...(process.env.DATABASE_URL ? { DATABASE_URL: process.env.DATABASE_URL } : {}),
  ...(process.env.REDIS_URL ? { REDIS_URL: process.env.REDIS_URL } : {}),
  ...(engine ? { PRISMA_QUERY_ENGINE_LIBRARY: engine } : {}),
  DB_ERROR_DETAILS: '1',
  AUTH_SECRET: 'playwright-only-secret-for-cadencedesk-identity',
  EMAIL_FROM: 'Superstar Test <test@example.invalid>',
  RESEND_API_KEY: 'playwright-only-test-key',
  CADENCEDESK_E2E_MAIL_FILE: mailFile,
};

export default defineConfig({
  testDir: './tests/e2e',
  // On GitHub, failures also appear as annotations, which can be read without signing in to see the job log.
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: [{
    command: 'node --import ./scripts/capture-resend.mjs --import ./scripts/mock-linkedin.mjs --import ./scripts/mock-meta.mjs --import ./scripts/mock-youtube-x.mjs --import ./scripts/mock-storage.mjs apps/web/node_modules/next/dist/bin/next start apps/web -H 127.0.0.1 -p 3930',
    url: baseURL + '/health',
    env: {
      ...sharedEnv,
      APP_URL: baseURL,
      BILLING_PLAN_LIMITS: '{"free":{"limits":{"seats":3}}}',
      AUTH_URL: baseURL,
      OPENAI_API_KEY: 'playwright-ai-test-key',
      OPENAI_TEXT_MODEL: 'playwright-fixture',
      OPENAI_TRANSCRIBE_MODEL: 'playwright-transcribe-fixture',
      AI_TRANSCRIBE_BASE_CREDITS: '2',
      MEDIA_CLIPPING_ENABLED: 'true',
      OBJECT_STORAGE_ENDPOINT: 'http://127.0.0.1:3931',
      OBJECT_STORAGE_BUCKET: 'playwright-fixture',
      OBJECT_STORAGE_ACCESS_KEY: 'playwright-access',
      OBJECT_STORAGE_SECRET_KEY: 'playwright-storage-secret',
      AI_TEXT_BASE_CREDITS: '2',
      AI_CREDIT_MARKUP: '2',
      AI_STARTER_CREDITS: '4',
      RSS_ALLOWED_FEEDS: 'https://news.example.invalid/feed.xml',
      WEBHOOK_ALLOWED_ENDPOINTS: 'https://hooks.example.invalid/published',
      META_APP_ID: '123456789',
      META_APP_SECRET: 'fixture-meta-app-secret',
      META_GRAPH_VERSION: 'v27.0',
      INSTAGRAM_APP_ID: '987654321',
      INSTAGRAM_APP_SECRET: 'fixture-instagram-app-secret',
      LINKEDIN_CLIENT_ID: 'playwright-linkedin-id',
      LINKEDIN_CLIENT_SECRET: 'playwright-linkedin-secret',
      YOUTUBE_CLIENT_ID: 'playwright-youtube-id',
      YOUTUBE_CLIENT_SECRET: 'playwright-youtube-secret',
      X_CLIENT_ID: 'playwright-x-id',
      X_CLIENT_SECRET: 'playwright-x-secret',
      TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 0x23).toString('base64'),
    },
  }, {
    command: 'node --import ./scripts/capture-resend.mjs --import ./scripts/mock-razorpay.mjs apps/web/node_modules/next/dist/bin/next start apps/web -H 127.0.0.1 -p 3932',
    url: hostedURL + '/health',
    env: {
      ...sharedEnv,
      APP_MODE: 'hosted',
      APP_URL: hostedURL,
      AUTH_URL: hostedURL,
      RAZORPAY_KEY_ID: 'rzp_test_playwright',
      RAZORPAY_KEY_SECRET: 'playwright-razorpay-secret',
      RAZORPAY_WEBHOOK_SECRET: 'playwright-razorpay-webhook',
      RAZORPAY_PLAN_CREATOR_MONTHLY: 'plan_CreatorInr',
      RAZORPAY_PLAN_TEAM_MONTHLY: 'plan_TeamInr',
      RAZORPAY_PLAN_AGENCY_MONTHLY: 'plan_AgencyInr',
      RAZORPAY_PLAN_CREATOR_MONTHLY_USD: 'plan_CreatorUsd',
      RAZORPAY_PLAN_TEAM_MONTHLY_USD: 'plan_TeamUsd',
      RAZORPAY_PLAN_AGENCY_MONTHLY_USD: 'plan_AgencyUsd',
    },
  }],
});
