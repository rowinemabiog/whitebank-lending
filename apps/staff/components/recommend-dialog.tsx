'use client';

import { useActionState, useRef, useState } from 'react';
import { recommend } from '@/app/(shell)/case/[id]/actions';
import { peso } from '@/lib/format';
import { DECISIONS, REASONS } from '@/lib/recommendation';

const FIELD =
  'w-full rounded-[12px] border border-border-x bg-paper px-3 py-[9px] text-[13px] text-text-strong';
const LABEL = 'text-[10.5px] font-bold tracking-[.08em] text-muted uppercase';
const BUTTON =
  'cursor-pointer rounded-sm border px-3 py-1.5 text-[13px] font-bold disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY = `${BUTTON} border-ink-800 bg-ink-800 text-white hover:bg-ink-900`;
const SECONDARY = `${BUTTON} border-border-x bg-paper text-text-strong hover:bg-slate-050`;

interface Props {
  caseId: string;
  requested: { amount: string; tenorMonths: number };
  ai: { amount: string; tenorMonths: number } | null;
}

export function RecommendDialog(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(0);
  const close = () => dialog.current?.close();
  return (
    <>
      <button
        type="button"
        className={PRIMARY}
        onClick={() => {
          setOpened((n) => n + 1);
          dialog.current?.showModal();
        }}
      >
        Recommend decision
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="rec-title"
        className="m-auto max-h-[90vh] w-[min(560px,calc(100%-32px))] rounded-[16px] bg-paper p-0 shadow-lg backdrop:bg-[rgba(22,22,30,.45)]"
      >
        <RecommendForm key={opened} {...props} onCancel={close} />
      </dialog>
    </>
  );
}

function RecommendForm({ caseId, requested, ai, onCancel }: Props & { onCancel: () => void }) {
  const [state, action, pending] = useActionState(recommend, null);
  const v = state?.values ?? {
    decision: 'counter',
    amount: (ai?.amount ?? requested.amount).split('.')[0],
    tenorMonths: String(requested.tenorMonths),
    reasonCode: '',
    rationale: '',
  };
  // React resets a form after its action and a <select> ignores a new defaultValue, so a refusal remounts the form.
  return (
    <form key={state ? JSON.stringify(state) : 'new'} action={action}>
      <input type="hidden" name="id" value={caseId} />
      <input type="hidden" name="requestedAmount" value={requested.amount} />
      <input type="hidden" name="requestedTenor" value={requested.tenorMonths} />
      <div className="px-[18px] pt-4 pb-1.5">
        <h2 id="rec-title" className="text-[18px] font-extrabold text-text-strong">
          Recommend a decision
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          {ai
            ? `AI recommendation: approve ${peso(ai.amount)} over ${ai.tenorMonths} months. A different recommendation needs a reason code.`
            : 'No AI terms: any approval or counter-offer needs a reason code.'}
        </p>
      </div>
      <div className="grid gap-3 px-[18px] py-2.5">
        <div className="grid gap-[5px]">
          <label htmlFor="rec-decision" className={LABEL}>
            Recommendation
          </label>
          <select id="rec-decision" name="decision" defaultValue={v.decision} className={FIELD}>
            {Object.entries(DECISIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-[5px]">
            <label htmlFor="rec-amount" className={LABEL}>
              Amount (₱)
            </label>
            <input
              id="rec-amount"
              name="amount"
              type="number"
              step={1}
              min={0}
              defaultValue={v.amount}
              className={FIELD}
            />
          </div>
          <div className="grid gap-[5px]">
            <label htmlFor="rec-tenor" className={LABEL}>
              Tenor (months)
            </label>
            <input
              id="rec-tenor"
              name="tenorMonths"
              type="number"
              min={1}
              defaultValue={v.tenorMonths}
              className={FIELD}
            />
          </div>
        </div>
        <div className="grid gap-[5px]">
          <label htmlFor="rec-reason" className={LABEL}>
            Reason code (required when different from the AI recommendation)
          </label>
          <select id="rec-reason" name="reasonCode" defaultValue={v.reasonCode} className={FIELD}>
            <option value="">Select a reason</option>
            {Object.entries(REASONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-[5px]">
          <label htmlFor="rec-rationale" className={LABEL}>
            Rationale
          </label>
          <textarea
            id="rec-rationale"
            name="rationale"
            required
            maxLength={2000}
            rows={3}
            defaultValue={v.rationale}
            className={FIELD}
          />
        </div>
        {state?.error && (
          <p role="alert" className="text-[12.5px] font-semibold text-red-700">
            {state.error}
          </p>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-border-s px-[18px] pt-3 pb-4">
        <button type="button" className={SECONDARY} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={PRIMARY} disabled={pending}>
          Send to approver
        </button>
      </div>
    </form>
  );
}
