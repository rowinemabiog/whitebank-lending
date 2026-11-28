import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const envWt = `${__dirname}/../../.env.wt`;
if (existsSync(envWt)) process.loadEnvFile(envWt);
const TEST_PORT_OFFSET = 5;
const staffPort = Number(process.env.STAFF_PORT ?? 3000) + TEST_PORT_OFFSET;
const apiPort = Number(process.env.API_PORT ?? 3001) + TEST_PORT_OFFSET;
const baseURL = `http://localhost:${staffPort}`;
export const apiUrl = `http://localhost:${apiPort}`;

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
      env: { IDENTITY_MODE: 'simulated', PORT: String(apiPort) },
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
