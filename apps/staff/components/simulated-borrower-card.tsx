'use client';

import { useActionState } from 'react';
import { simulateBorrower } from '@/app/(shell)/case/[id]/actions';
import type { components } from '@/lib/api-types';

type Action = NonNullable<components['schemas']['CaseDetailDto']['simulatedBorrowerAction']>;

const COPY: Record<Action, string> = {
  'upload-statements': 'The borrower uploads the requested bank statements in the WhiteBank app.',
  'accept-offer': 'The borrower reviews the disclosure statement and accepts the offer.',
  sign: 'The borrower e-signs the loan agreement, disclosure statement and promissory note.',
};

export function SimulatedBorrowerCard({ caseId, action }: { caseId: string; action: Action }) {
  const [error, run, pending] = useActionState(simulateBorrower, null);
  return (
    <section
      aria-labelledby="sim-title"
      className="rounded-md border-[1.5px] border-dashed border-blue-100 bg-blue-050 px-3.5 py-3"
    >
      <h2
        id="sim-title"
        className="mb-1 text-[11px] font-bold tracking-[.1em] text-blue-700 uppercase"
      >
        Borrower side · simulated
      </h2>
      <p className="mb-2 text-[12.5px] text-ink-700">{COPY[action]}</p>
      <form action={run}>
        <input type="hidden" name="id" value={caseId} />
        <input type="hidden" name="action" value={action} />
        <button
          type="submit"
          disabled={pending}
          className="cursor-pointer rounded-sm border border-ink-800 bg-ink-800 px-2.5 py-1 text-[12.5px] font-bold text-white hover:bg-ink-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Simulate borrower action
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] font-semibold text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
