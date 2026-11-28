import { expect, type APIRequestContext } from '@playwright/test';
import { apiUrl, channelClient } from '../playwright.config';

export async function signedApplicant(
  request: APIRequestContext,
  disbursementAccountRef = 'SYN-ACCT-F1-0001',
): Promise<string> {
  const token = await request.post(`${apiUrl}/v1/oauth/token`, {
    form: {
      grant_type: 'client_credentials',
      client_id: channelClient.id,
      client_secret: channelClient.secret,
    },
  });
  expect(token.status()).toBe(200);
  const headers = {
    Authorization: `Bearer ${(await token.json()).access_token}`,
    'X-Customer-Ref': 'SYN-F1-PRIME',
  };
  const fullName = `Synthetic Booking Applicant ${Date.now()}`;
  const submitted = await request.post(`${apiUrl}/v1/applications`, {
    headers,
    data: {
      productCode: 'PL',
      amount: '150000.00',
      tenorMonths: 24,
      declaredMonthlyIncome: '78000.00',
      applicant: { fullName, birthDate: '1988-04-12' },
      disbursementAccountRef,
      channel: 'mobile',
      consents: [
        { type: 'credit_check', termsVersion: 'CC-2026.1' },
        { type: 'data_processing', termsVersion: 'DP-2026.1' },
        { type: 'terms', termsVersion: 'TC-2026.1' },
      ],
    },
  });
  expect(submitted.status()).toBe(201);
  const id = (await submitted.json()).id as string;
  const accept = { acknowledged: true, disclosureVersion: 'TIL-PH-2026.1', channel: 'mobile' };
  await expect
    .poll(
      async () =>
        (
          await request.post(`${apiUrl}/v1/applications/${id}/offer/acceptance`, {
            headers,
            data: accept,
          })
        ).status(),
      { timeout: 15_000 },
    )
    .toBe(201);
  await expect
    .poll(
      async () =>
        (await request.post(`${apiUrl}/v1/applications/${id}/signature`, { headers })).status(),
      { timeout: 15_000 },
    )
    .toBeLessThan(300);
  return fullName;
}
