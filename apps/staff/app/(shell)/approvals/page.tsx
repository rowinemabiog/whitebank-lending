import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { DeclineDialog } from '@/components/decline-dialog';
import { PageHeader } from '@/components/page-header';
import { authed } from '@/lib/api';
import type { components } from '@/lib/api-types';
import { peso } from '@/lib/format';
import { getMe, requireRoute } from '@/lib/session';

type Authority = components['schemas']['ApprovalAuthorityDto'];
type Recommendation = components['schemas']['CaseRecommendationDto'];

const ERROR_TEXT = {
  authority: '',
  own: 'You recommended this case. Another approver must decide it.',
  mismatch: 'This action does not match the recommendation.',
  stale: 'This case is no longer waiting for approval.',
};
type ErrorCode = keyof typeof ERROR_TEXT;
const DONE_TEXT = {
  approved: 'Approved. Offer sent to the borrower.',
  returned: 'Returned to the officer.',
  declined: 'Declined.',
};

const DONE = { approve: 'approved', return: 'returned', decline: 'declined' } as const;

async function decide(formData: FormData) {
  'use server';
  const id = String(formData.get('id'));
  const action = formData.get('action');
  if (action !== 'approve' && action !== 'return' && action !== 'decline')
    throw new Error('Unknown approval action');
  const { response, error } = await (
    await authed()
  ).POST('/v1/cases/{id}/approval', { params: { path: { id } }, body: { action } });
  const detail = String((error as { detail?: unknown } | undefined)?.detail ?? '');
  const code: ErrorCode | null = response.ok
    ? null
    : response.status === 403 && detail.startsWith('Above your authority')
      ? 'authority'
      : response.status === 403
        ? 'own'
        : response.status === 422
          ? 'mismatch'
          : response.status === 404 || response.status === 409
            ? 'stale'
            : null;
  if (!response.ok && !code) throw new Error(`POST approval failed with ${response.status}`);
  revalidatePath('/approvals');
  redirect(code ? `/approvals?error=${code}` : `/approvals?done=${DONE[action]}`);
}

function gradeList(grades: string[]) {
  const sorted = grades.toSorted();
  const contiguous = sorted.every(
    (g, i) => i === 0 || g.charCodeAt(0) === sorted[i - 1].charCodeAt(0) + 1,
  );
  return contiguous && sorted.length > 1 ? `${sorted[0]}–${sorted.at(-1)}` : sorted.join(', ');
}

const authorityText = (a: Authority | null) =>
  a ? `Authority ${peso(a.limit)} · grades ${gradeList(a.grades)}` : 'No approval authority';

const recommendationText = (r: Recommendation) =>
  r.decision === 'decline'
    ? 'Decline'
    : `${r.decision === 'counter' ? 'Counter-offer' : 'Approve'} ${peso(r.amount!)} / ${r.tenorMonths} months`;

const BUTTON =
  'cursor-pointer rounded-sm border px-3 py-1.5 text-[13px] font-bold whitespace-nowrap';

export default async function Approvals({ searchParams }: PageProps<'/approvals'>) {
  const item = await requireRoute('approvals');
  const { roles } = await getMe();
  const approver = roles.includes('approver');
  const { data, response } = await (await authed()).GET('/v1/approvals');
  if (!data) throw new Error(`GET /v1/approvals failed with ${response.status}`);

  const { error, done } = await searchParams;
  const alert =
    typeof error === 'string' && Object.hasOwn(ERROR_TEXT, error)
      ? error === 'authority'
        ? data.authority
          ? `Above your authority. Your limit is ${peso(data.authority.limit)}, grades ${gradeList(data.authority.grades)}.`
          : 'Above your authority. You have no approval authority.'
        : ERROR_TEXT[error as ErrorCode]
      : null;
  const status =
    typeof done === 'string' && Object.hasOwn(DONE_TEXT, done)
      ? DONE_TEXT[done as keyof typeof DONE_TEXT]
      : null;
  const head = ['Applicant', 'Product', 'Requested', 'Grade', 'Recommendation'].concat(
    approver ? [''] : [],
  );

  return (
    <>
      <PageHeader
        icon="approvals"
        group={item.group}
        title={item.label}
        description={authorityText(data.authority)}
      />
      {alert && (
        <p
          role="alert"
          className="mb-3.5 rounded-md border border-red-700 bg-red-050 px-4 py-3 text-[13px] text-red-700"
        >
          {alert}
        </p>
      )}
      {status && (
        <p
          role="status"
          className="mb-3.5 rounded-md border border-green-700 bg-green-050 px-4 py-3 text-[13px] text-green-700"
        >
          {status}
        </p>
      )}
      <div className="overflow-x-auto rounded-md border border-border bg-card shadow-card">
        <table className="w-full text-left text-[13.5px]">
          <thead className="border-b border-border text-[11.5px] font-bold tracking-[.06em] text-muted uppercase">
            <tr>
              {head.map((h, i) => (
                <th key={i} className="px-4 py-2.5">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.cases.map((c) => (
              <tr key={c.id} className="border-b border-border-s last:border-0">
                <td className="px-4 py-3">
                  <Link href={`/case/${c.id}`} className="hover:text-gold-700">
                    <b className="text-text-strong">{c.displayName}</b>
                  </Link>
                </td>
                <td className="px-4 py-3">{c.productName}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {peso(c.amount)} / {c.tenorMonths} months
                </td>
                <td className="px-4 py-3">{c.grade ?? '—'}</td>
                <td className="px-4 py-3">
                  <b className="text-text-strong">{recommendationText(c.recommendation)}</b>
                  {c.recommendation.override && (
                    <span className="ml-1.5 inline-flex rounded-full bg-gold-050 px-2 py-0.5 text-[11.5px] font-semibold text-gold-700 shadow-[inset_0_0_0_1px_var(--color-gold-200)]">
                      Override
                    </span>
                  )}
                  <small className="block text-muted">by {c.recommendation.recommendedBy}</small>
                </td>
                {approver && (
                  <td className="px-4 py-3">
                    <form action={decide} className="flex justify-end gap-2">
                      <input type="hidden" name="id" value={c.id} />
                      {c.recommendation.decision === 'decline' ? (
                        <DeclineDialog caseId={c.id} />
                      ) : (
                        <button
                          type="submit"
                          name="action"
                          value="approve"
                          className={`${BUTTON} border-ink-800 bg-ink-800 text-white hover:bg-ink-900`}
                        >
                          Approve
                        </button>
                      )}
                      <button
                        type="submit"
                        name="action"
                        value="return"
                        className={`${BUTTON} border-border bg-card text-text-strong hover:bg-slate-050`}
                      >
                        Return
                      </button>
                    </form>
                  </td>
                )}
              </tr>
            ))}
            {data.cases.length === 0 && (
              <tr>
                <td colSpan={head.length} className="px-4 py-8 text-center text-muted">
                  No recommendations waiting
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
