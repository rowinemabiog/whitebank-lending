'use client';

import { useActionState, useRef } from 'react';
import { requestDocuments } from '@/app/(shell)/case/[id]/actions';

const BUTTON =
  'cursor-pointer rounded-sm border px-3 py-1.5 text-[13px] font-bold disabled:cursor-not-allowed disabled:opacity-50';
const PRIMARY = `${BUTTON} border-ink-800 bg-ink-800 text-white hover:bg-ink-900`;
const SECONDARY = `${BUTTON} border-border-x bg-paper text-text-strong hover:bg-slate-050`;

export function RequestDocumentsDialog({ caseId }: { caseId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, action, pending] = useActionState(requestDocuments, null);
  return (
    <>
      <button type="button" className={SECONDARY} onClick={() => dialog.current?.showModal()}>
        Request documents
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="req-title"
        className="m-auto max-h-[90vh] w-[min(520px,calc(100%-32px))] rounded-[16px] bg-paper p-0 shadow-lg backdrop:bg-[rgba(22,22,30,.45)]"
      >
        <form action={action}>
          <input type="hidden" name="id" value={caseId} />
          <div className="px-[18px] pt-4 pb-1.5">
            <h2 id="req-title" className="text-[18px] font-extrabold text-text-strong">
              Request documents from the borrower
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              The request appears in the borrower&apos;s app.
            </p>
          </div>
          <div className="grid gap-3 px-[18px] py-2.5">
            <p className="rounded-md border border-border bg-slate-050 px-3 py-2.5 text-[13px] font-semibold text-text-strong">
              Bank statements, last 3 months
            </p>
            {error && (
              <p role="alert" className="text-[12.5px] font-semibold text-red-700">
                {error}
              </p>
            )}
          </div>
          <div className="flex justify-end gap-2 border-t border-border-s px-[18px] pt-3 pb-4">
            <button type="button" className={SECONDARY} onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button type="submit" className={PRIMARY} disabled={pending}>
              Send request
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
