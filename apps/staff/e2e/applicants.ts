import { expect, type APIRequestContext } from '@playwright/test';
import { apiUrl, channelClient } from '../playwright.config';

async function submittedPrime(
  request: APIRequestContext,
  fullName: string,
  disbursementAccountRef = 'SYN-ACCT-F1-0001',
) {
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
  return { id: (await submitted.json()).id as string, headers };
}

export async function signedApplicant(
  request: APIRequestContext,
  disbursementAccountRef = 'SYN-ACCT-F1-0001',
): Promise<string> {
  const fullName = `Synthetic Booking Applicant ${Date.now()}`;
  const { id, headers } = await submittedPrime(request, fullName, disbursementAccountRef);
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

export async function offeredApplicant(request: APIRequestContext): Promise<string> {
  const fullName = `Synthetic Offered Applicant ${Date.now()}`;
  const { id, headers } = await submittedPrime(request, fullName);
  await expect
    .poll(
      async () =>
        (await request.get(`${apiUrl}/v1/applications/${id}/offer`, { headers })).status(),
      { timeout: 15_000 },
    )
    .toBe(200);
  return fullName;
}

export interface Referred {
  name: string;
  applicationId: string;
  caseId: string;
  borrower: Record<string, string>;
  officer: Record<string, string>;
}

export async function referredApplicant(request: APIRequestContext): Promise<string> {
  return (await referredApplication(request)).name;
}

export async function referredApplication(
  request: APIRequestContext,
  customerRef = 'SYN-F2-THIN',
): Promise<Referred> {
  const token = await request.post(`${apiUrl}/v1/oauth/token`, {
    form: {
      grant_type: 'client_credentials',
      client_id: channelClient.id,
      client_secret: channelClient.secret,
    },
  });
  expect(token.status()).toBe(200);
  const borrower = {
    Authorization: `Bearer ${(await token.json()).access_token}`,
    'X-Customer-Ref': customerRef,
  };
  const name = `Synthetic Referred Applicant ${Date.now()}`;
  const submitted = await request.post(`${apiUrl}/v1/applications`, {
    headers: borrower,
    data: {
      productCode: 'PL',
      amount: '200000.00',
      tenorMonths: 36,
      declaredMonthlyIncome: '56000.00',
      applicant: { fullName: name, birthDate: `${new Date().getUTCFullYear() - 27}-01-01` },
      disbursementAccountRef: 'SYN-ACCT-F2-0001',
      channel: 'web',
      consents: [
        { type: 'credit_check', termsVersion: 'CC-2026.1' },
        { type: 'data_processing', termsVersion: 'DP-2026.1' },
        { type: 'terms', termsVersion: 'TC-2026.1' },
      ],
    },
  });
  expect(submitted.status()).toBe(201);
  const applicationId = (await submitted.json()).id as string;
  const session = await request.post(`${apiUrl}/v1/auth/sessions`, {
    data: { username: 'officer' },
  });
  const officer = { Authorization: `Bearer ${(await session.json()).token}` };
  let caseId = '';
  await expect
    .poll(
      async () => {
        const cases = (await (
          await request.get(`${apiUrl}/v1/cases`, { headers: officer })
        ).json()) as { id: string; displayName: string; stage: string }[];
        const c = cases.find((x) => x.displayName === name);
        caseId = c?.id ?? '';
        return c?.stage;
      },
      { timeout: 15_000 },
    )
    .toBe('review');
  return { name, applicationId, caseId, borrower, officer };
}

export async function requestedStatements(request: APIRequestContext, r: Referred) {
  const requested = await request.post(`${apiUrl}/v1/cases/${r.caseId}/document-requests`, {
    headers: r.officer,
    data: { documentType: 'bank_statements' },
  });
  expect(requested.status()).toBe(201);
}

export async function uploadedStatements(request: APIRequestContext, r: Referred, files = 3) {
  await requestedStatements(request, r);
  const form = new FormData();
  form.append('type', 'bank_statements');
  for (let i = 1; i <= files; i++)
    form.append(
      'files',
      new Blob([`%PDF-1.4 synthetic statement ${i}`], { type: 'application/pdf' }),
      `statement-${i}.pdf`,
    );
  const uploaded = await request.post(`${apiUrl}/v1/applications/${r.applicationId}/documents`, {
    headers: r.borrower,
    multipart: form,
  });
  expect(uploaded.status()).toBe(201);
}

export async function recommendedApplicant(
  request: APIRequestContext,
  persona: 'SYN-F2-THIN' | 'SYN-OUTAGE' = 'SYN-F2-THIN',
  decision: 'counter' | 'decline' = 'counter',
): Promise<string> {
  const r = await referredApplication(request, persona);
  const recommended = await request.post(`${apiUrl}/v1/cases/${r.caseId}/recommendation`, {
    headers: r.officer,
    data:
      decision === 'decline'
        ? {
            decision: 'decline',
            reasonCode: 'HIGHER_RISK',
            rationale: 'Obligations are too high for the income.',
          }
        : persona === 'SYN-OUTAGE'
          ? {
              decision: 'approve',
              amount: '200000.00',
              tenorMonths: 36,
              reasonCode: 'POLICY_EXCEPTION',
              rationale: 'Approve as requested; scoring was unavailable.',
            }
          : {
              decision: 'counter',
              amount: '120000.00',
              tenorMonths: 36,
              reasonCode: 'VERIFIED_INCOME',
              rationale: 'Statements confirm salary; repayments stay low.',
            },
  });
  expect(recommended.status()).toBe(201);
  return r.name;
}

export async function counterOfferedApplicant(request: APIRequestContext): Promise<string> {
  const name = await recommendedApplicant(request);
  const session = await request.post(`${apiUrl}/v1/auth/sessions`, {
    data: { username: 'approver' },
  });
  const approver = { Authorization: `Bearer ${(await session.json()).token}` };
  const cases = (await (await request.get(`${apiUrl}/v1/cases`, { headers: approver })).json()) as {
    id: string;
    displayName: string;
  }[];
  const c = cases.find((x) => x.displayName === name)!;
  const approved = await request.post(`${apiUrl}/v1/cases/${c.id}/approval`, {
    headers: approver,
    data: { action: 'approve' },
  });
  expect(approved.status()).toBe(201);
  return name;
}
