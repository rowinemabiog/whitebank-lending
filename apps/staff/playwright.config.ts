import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const envWt = `${__dirname}/../../.env.wt`;
if (existsSync(envWt)) process.loadEnvFile(envWt);
const TEST_PORT_OFFSET = 5;
const staffPort = Number(process.env.STAFF_PORT ?? 3000) + TEST_PORT_OFFSET;
const apiPort = Number(process.env.API_PORT ?? 3001) + TEST_PORT_OFFSET;
const baseURL = `http://localhost:${staffPort}`;
export const apiUrl = `http://localhost:${apiPort}`;
// The dev channel client from apps/api/.env.example; its placeholder secret is refused only in production.
export const channelClient = {
  tenantId: '00000000-0000-4000-8000-000000000001',
  id: 'whitebank-app-dev',
  secret: 'dev-only-channel-secret-change-me-0000',
};

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: { baseURL },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command:
        'pnpm --filter @whitebank-lending/api exec typeorm -d dist/db/data-source.js migration:run && pnpm --filter @whitebank-lending/api exec node dist/db/seed.js && pnpm --filter @whitebank-lending/api start',
      url: `${apiUrl}/v1/health`,
      env: {
        IDENTITY_MODE: 'simulated',
        THROTTLE_LIMIT: '10000',
        PORT: String(apiPort),
        CHANNEL_CLIENT_TENANT_ID: channelClient.tenantId,
        CHANNEL_CLIENT_ID: channelClient.id,
        CHANNEL_CLIENT_SECRET: channelClient.secret,
      },
      timeout: 180_000,
    },
    {
      command: `pnpm dev --port ${staffPort}`,
      url: `${baseURL}/sign-in`,
      env: { API_URL: apiUrl },
      timeout: 180_000,
    },
  ],
});
