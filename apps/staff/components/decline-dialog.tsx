'use client';

import { useRef } from 'react';
import { useFormStatus } from 'react-dom';

const BUTTON =
  'cursor-pointer rounded-sm border px-3 py-1.5 text-[13px] font-bold whitespace-nowrap';
const DANGER = `${BUTTON} disabled:cursor-not-allowed disabled:opacity-50 border-red-700 bg-red-700 text-white hover:bg-red-500`;
const SECONDARY = `${BUTTON} border-border-x bg-paper text-text-strong hover:bg-slate-050`;

/** Render inside the row's form: the dialog's Decline submits it with action=decline. */
export function DeclineDialog({ caseId }: { caseId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { pending } = useFormStatus();
  const titleId = `decline-title-${caseId}`;
  return (
    <>
      <button type="button" className={DANGER} onClick={() => dialog.current?.showModal()}>
        Decline
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        className="m-auto w-[min(440px,calc(100%-32px))] rounded-[16px] bg-paper p-0 text-left shadow-lg backdrop:bg-[rgba(22,22,30,.45)]"
      >
        <div className="px-[18px] pt-4 pb-3">
          <h2 id={titleId} className="text-[18px] font-extrabold text-text-strong">
            Decline this application?
          </h2>
          <p className="mt-1 text-[13px] whitespace-normal text-muted">
            The borrower sees a plain-language decline with reason codes and no internal scores.
          </p>
        </div>
        <div className="flex justify-end gap-2 border-t border-border-s px-[18px] pt-3 pb-4">
          <button type="button" className={SECONDARY} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" name="action" value="decline" className={DANGER} disabled={pending}>
            Decline
          </button>
        </div>
      </dialog>
    </>
  );
}
