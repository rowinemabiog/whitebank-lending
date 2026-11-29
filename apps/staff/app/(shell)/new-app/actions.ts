'use server';

import { redirect } from 'next/navigation';
import { authed } from '@/lib/api';
import type { components } from '@/lib/api-types';

type ConsentType = components['schemas']['ConsentDto']['type'];

const CONSENT_VERSIONS: [ConsentType, string][] = [
  ['credit_check', 'CC-2026.1'],
  ['data_processing', 'DP-2026.1'],
  ['terms', 'TC-2026.1'],
];

export type AssistedState = { error: string; values: Record<string, string> } | null;

const POLL_MS = 250;
const POLL_FOR_MS = 5_000;

export async function submitAssisted(_: AssistedState, formData: FormData): Promise<AssistedState> {
  const values = Object.fromEntries(
    [...formData].map(([k, v]) => [k, String(v)] as [string, string]),
  );
  const api = await authed();
  const { data, response, error } = await api.POST('/v1/assisted-applications', {
    body: {
      cif: values.cif,
      productCode: values.productCode,
      purpose: values.purpose,
      amount: values.amount,
      tenorMonths: Number(values.tenorMonths),
      declaredMonthlyIncome: values.declaredMonthlyIncome,
      applicant: { fullName: values.fullName, birthDate: values.birthDate },
      disbursementAccountRef: values.disbursementAccountRef,
      consents: CONSENT_VERSIONS.filter(([type]) => formData.has(type)).map(
        ([type, termsVersion]) => ({ type, termsVersion }),
      ),
    },
  });
  if (data) redirect(await waitForDecidedCasePath(api, data.id));
  if ([400, 422, 503].includes(response.status)) {
    const problem = error as { detail?: unknown; errors?: unknown } | undefined;
    const message = Array.isArray(problem?.errors)
      ? problem.errors.join('; ')
      : String(problem?.detail ?? 'Check the application and try again.');
    return { error: message, values };
  }
  throw new Error(`POST /v1/assisted-applications failed with ${response.status}`);
}

async function waitForDecidedCasePath(
  api: Awaited<ReturnType<typeof authed>>,
  applicationId: string,
) {
  for (let waited = 0; waited < POLL_FOR_MS; waited += POLL_MS) {
    const { data } = await api.GET('/v1/cases', { params: { query: { status: 'all' } } });
    const c = data?.find((x) => x.applicationId === applicationId);
    if (c && c.stage !== 'submitted') return `/case/${encodeURIComponent(c.id)}`;
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
  return '/apps';
}
