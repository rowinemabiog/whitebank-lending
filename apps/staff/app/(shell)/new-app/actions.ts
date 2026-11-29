'use server';

import { redirect } from 'next/navigation';
import { authed } from '@/lib/api';
import { CONSENTS } from '@/lib/consents';
import { peso } from '@/lib/format';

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
      consents: CONSENTS.filter(({ type }) => formData.has(type)).map(({ type, termsVersion }) => ({
        type,
        termsVersion,
      })),
    },
  });
  if (data) redirect(await waitForDecidedCasePath(api, data.id));
  if ([400, 422, 503].includes(response.status)) {
    const problem = error as { detail?: unknown; errors?: unknown } | undefined;
    const detail = Array.isArray(problem?.errors)
      ? problem.errors.join('; ')
      : String(problem?.detail ?? '');
    return { error: forOfficer(detail), values };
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

// ponytail: matches the intake API's refusal texts; an unknown one falls through with its detail.
function forOfficer(detail: string) {
  const consents = /^Missing consents: (.+)$/.exec(detail);
  if (consents) {
    const missing = consents[1].split(', ');
    const labels = CONSENTS.filter((c) => missing.includes(c.type)).map((c) => c.label);
    return `Tick every consent before submitting. Missing: ${labels.join(', ')}.`;
  }
  const amount = /^amount must be from ([\d.]+) to ([\d.]+)$/.exec(detail);
  if (amount) return `Amount must be between ${peso(amount[1])} and ${peso(amount[2])}.`;
  const tenor = /^tenorMonths must be from (\d+) to (\d+)$/.exec(detail);
  if (tenor) return `Tenor must be ${tenor[1]} to ${tenor[2]} months.`;
  if (detail === 'declaredMonthlyIncome must be greater than 0')
    return 'Declared monthly income must be more than ₱0.';
  if (detail === 'Core banking is unavailable')
    return 'Core banking is unavailable right now. Try again in a few minutes.';
  return `The application could not be submitted${detail ? `: ${detail}` : '.'}`;
}
