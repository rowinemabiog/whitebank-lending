'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { authed } from '@/lib/api';
import type { components } from '@/lib/api-types';
import type { Recommendation, ReasonCode, RecommendState } from '@/lib/recommendation';

export async function recommend(_: RecommendState, formData: FormData): Promise<RecommendState> {
  const field = (name: string) => String(formData.get(name) ?? '');
  const id = field('id');
  const values = {
    decision: field('decision'),
    amount: field('amount'),
    tenorMonths: field('tenorMonths'),
    reasonCode: field('reasonCode'),
    rationale: field('rationale'),
  };
  const decision = values.decision as Recommendation['decision'];
  const terms =
    decision === 'decline'
      ? {}
      : decision === 'approve'
        ? { amount: field('requestedAmount'), tenorMonths: Number(field('requestedTenor')) }
        : { amount: `${values.amount}.00`, tenorMonths: Number(values.tenorMonths) };
  const { response, error } = await (
    await authed()
  ).POST('/v1/cases/{id}/recommendation', {
    params: { path: { id } },
    body: {
      decision,
      ...terms,
      ...(values.reasonCode && { reasonCode: values.reasonCode as ReasonCode }),
      rationale: values.rationale,
    },
  });
  if (response.ok) {
    revalidatePath(`/case/${id}`);
    redirect(`/case/${encodeURIComponent(id)}`);
  }
  const detail = String((error as { detail?: unknown } | undefined)?.detail ?? '');
  const message =
    response.status === 404 || response.status === 409
      ? 'This case is no longer in review.'
      : response.status === 422 && detail.startsWith('This differs')
        ? 'This differs from the AI recommendation. Choose a reason code.'
        : response.status === 422 && detail.startsWith('Outside the product')
          ? "Amount or tenor is outside the product's limits."
          : response.status === 400 || response.status === 422
            ? 'Check the recommendation and try again.'
            : null;
  if (!message) throw new Error(`POST recommendation failed with ${response.status}`);
  return { error: message, values };
}

export async function requestDocuments(_: string | null, formData: FormData): Promise<string> {
  const id = String(formData.get('id') ?? '');
  const { response, error } = await (
    await authed()
  ).POST('/v1/cases/{id}/document-requests', {
    params: { path: { id } },
    body: { documentType: 'bank_statements' },
  });
  if (response.ok) {
    revalidatePath(`/case/${id}`);
    redirect(`/case/${encodeURIComponent(id)}`);
  }
  if (response.status === 404 || response.status === 409)
    return String(
      (error as { detail?: unknown } | undefined)?.detail ?? 'Could not send the request.',
    );
  throw new Error(`POST document-requests failed with ${response.status}`);
}

type SimulatedAction = components['schemas']['SimulatedBorrowerActionDto']['action'];

export async function simulateBorrower(_: string | null, formData: FormData): Promise<string> {
  const id = String(formData.get('id') ?? '');
  const { response, error } = await (
    await authed()
  ).POST('/v1/cases/{id}/simulated-borrower-action', {
    params: { path: { id } },
    body: { action: String(formData.get('action') ?? '') as SimulatedAction },
  });
  if (response.ok) {
    revalidatePath(`/case/${id}`);
    redirect(`/case/${encodeURIComponent(id)}`);
  }
  if ([404, 409, 422, 503].includes(response.status))
    return String(
      (error as { detail?: unknown } | undefined)?.detail ?? 'This action no longer applies.',
    );
  throw new Error(`POST simulated-borrower-action failed with ${response.status}`);
}
