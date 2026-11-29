import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Card } from '@/components/card';
import { PageHeader } from '@/components/page-header';
import { RepaymentSchedule } from '@/components/repayment-schedule';
import { authed } from '@/lib/api';
import type { components } from '@/lib/api-types';
import { peso } from '@/lib/format';
import { getMe, requireRoute } from '@/lib/session';

type Checklist = components['schemas']['ChecklistDto'];

async function submit(formData: FormData) {
  'use server';
  const applicationId = String(formData.get('applicationId'));
  // One key per application, so a double click or retry replays instead of conflicting (LND-BKG-004).
  const { response } = await (
    await authed()
  ).POST('/v1/bookings/{applicationId}', {
    params: { path: { applicationId }, header: { 'Idempotency-Key': `bk-${applicationId}` } },
  });
  if (!response.ok && ![404, 409, 422].includes(response.status))
    throw new Error(`POST booking failed with ${response.status}`);
  revalidatePath('/booking');
}

const APPROVAL_ERRORS: Record<number, keyof typeof ERROR_TEXT> = {
  403: 'maker',
  404: 'stale',
  409: 'stale',
  422: 'checklist',
  503: 'core',
};
const ERROR_TEXT = {
  maker: 'You prepared this booking; a different user must approve it.',
  core: 'Core banking is unavailable. Nothing was disbursed; the booking is still waiting for checker.',
  checklist: 'The checklist no longer passes; nothing was booked.',
  stale: 'This booking is no longer waiting for approval; nothing was booked.',
};

async function approve(formData: FormData) {
  'use server';
  const applicationId = String(formData.get('applicationId'));
  const { response } = await (
    await authed()
  ).POST('/v1/bookings/{applicationId}/approval', { params: { path: { applicationId } } });
  const error = APPROVAL_ERRORS[response.status];
  if (!response.ok && !error)
    throw new Error(`POST booking approval failed with ${response.status}`);
  revalidatePath('/booking');
  redirect(
    `/booking?application=${encodeURIComponent(applicationId)}${error ? `&error=${error}` : ''}`,
  );
}

export default async function Booking({ searchParams }: PageProps<'/booking'>) {
  const item = await requireRoute('booking');
  const { roles } = await getMe();
  const canSubmit = roles.includes('ops');
  const checker = roles.includes('opssup');
  const api = await authed();
  const [ready, pending] = await Promise.all([
    api.GET('/v1/bookings/ready'),
    api.GET('/v1/bookings/pending'),
  ]);
  if (!ready.data) throw new Error(`GET /v1/bookings/ready failed with ${ready.response.status}`);
  if (!pending.data)
    throw new Error(`GET /v1/bookings/pending failed with ${pending.response.status}`);

  const { application: param, error } = await searchParams;
  const selected =
    (typeof param === 'string' && param) ||
    (checker ? pending.data[0]?.applicationId : undefined) ||
    ready.data[0]?.applicationId;
  const alert =
    typeof error === 'string' &&
    Object.hasOwn(ERROR_TEXT, error) &&
    ERROR_TEXT[error as keyof typeof ERROR_TEXT];
  const checklist = selected
    ? await api.GET('/v1/bookings/{applicationId}/checklist', {
        params: { path: { applicationId: selected } },
      })
    : undefined;
  if (checklist && !checklist.data && checklist.response.status !== 404)
    throw new Error(`GET checklist failed with ${checklist.response.status}`);
  const name =
    [...ready.data, ...pending.data].find((x) => x.applicationId === selected)?.displayName ??
    selected;

  return (
    <>
      <PageHeader
        icon="book"
        group={item.group}
        title={item.label}
        description="Approved and signed loans ready to be created in core banking. A loan operations supervisor checks every booking."
      />
      {alert && (
        <p
          role="alert"
          className="mb-3.5 rounded-md border border-red-700 bg-red-050 px-4 py-3 text-[13px] text-red-700"
        >
          {alert}
        </p>
      )}
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,1fr)]">
        <div className="grid min-w-0 gap-3.5">
          <Card title="Ready to book" flush>
            <Table
              head={['Applicant', 'Product', 'Amount']}
              empty="Nothing ready to book"
              rows={ready.data.map((c) => ({
                id: c.applicationId,
                cells: [
                  <Link
                    key="name"
                    href={`/booking?application=${c.applicationId}`}
                    className="hover:text-gold-700"
                  >
                    <b className="text-text-strong">{c.displayName}</b>
                    <small className="block font-mono text-muted">{c.applicationId}</small>
                  </Link>,
                  c.productName,
                  peso(c.amount),
                ],
              }))}
              selected={selected}
            />
          </Card>
          <Card title={checker ? 'Waiting for your check' : 'Waiting for checker'} flush>
            <Table
              head={['Applicant', 'Amount', 'Maker', 'Key']}
              empty="None"
              rows={pending.data.map((b) => ({
                id: b.applicationId,
                cells: [
                  <Link
                    key="name"
                    href={`/booking?application=${b.applicationId}`}
                    className="hover:text-gold-700"
                  >
                    {b.displayName}
                  </Link>,
                  peso(b.amount),
                  b.makerName,
                  <span key="key" className="font-mono">
                    {b.idempotencyKey}
                  </span>,
                ],
              }))}
              selected={selected}
            />
          </Card>
        </div>
        {checklist?.data ? (
          <Card
            title={`${checklist.data.booking && !checklist.data.booking.bookedAt ? 'Booking check' : 'Pre-booking checklist'} · ${name}`}
          >
            <ChecklistBody checklist={checklist.data} canSubmit={canSubmit} canApprove={checker} />
          </Card>
        ) : (
          <Card title="Pre-booking checklist">
            <p className="text-center text-muted">
              <b className="block text-text-strong">Pick a case to book</b>
              Select a row to run its checklist.
            </p>
          </Card>
        )}
      </div>
    </>
  );
}

function ChecklistBody({
  checklist: c,
  canSubmit,
  canApprove,
}: {
  checklist: Checklist;
  canSubmit: boolean;
  canApprove: boolean;
}) {
  const detail = (label: string) => c.items.find((i) => i.label === label)?.detail;
  const terms = detail('Approvals complete');
  const account = detail('Disbursement account present');
  return (
    <>
      <ul aria-label="Checklist">
        {c.items.map((i) => (
          <li
            key={i.label}
            className="flex items-center gap-2.5 border-t border-border-s py-2 text-[13.5px] first:border-0"
          >
            <span
              className={`grid h-5 w-5 flex-none place-items-center rounded-full text-[11px] font-bold ${i.passed ? 'bg-green-050 text-green-700' : 'bg-red-050 text-red-700'}`}
            >
              <span aria-hidden="true">{i.passed ? '✓' : '✕'}</span>
              <span className="sr-only">{i.passed ? 'Passed' : 'Failed'}</span>
            </span>
            <span className="flex-1">{i.label}</span>
            <span className="text-right text-[12.5px] text-muted">{i.detail}</span>
          </li>
        ))}
      </ul>
      {c.booking?.bookedAt ? (
        <>
          <p className="mt-3 rounded-md border border-green-700 bg-green-050 px-4 py-3 text-[13px]">
            <b>Booked in core:</b> <span className="font-mono">{c.booking.coreLoanReference}</span>{' '}
            ({c.booking.providerMode}
            ). Disbursed to <span className="font-mono">{account}</span>, reference{' '}
            <span className="font-mono">{c.booking.disbursementReference}</span>. Approved by{' '}
            {c.booking.checkerName}.
          </p>
          <RepaymentSchedule lines={c.booking.schedule} />
        </>
      ) : c.booking ? (
        <>
          <p className="mt-3 rounded-md border border-border bg-lav px-4 py-3 text-[13px]">
            <b>Waiting for checker.</b> Submitted by {c.booking.makerName}, idempotency key{' '}
            <span className="font-mono">{c.booking.idempotencyKey}</span>. A loan operations
            supervisor must approve before the loan is created in core.
          </p>
          {canApprove ? (
            <form action={approve} className="mt-3">
              <p className="mb-3 text-[13px] text-muted">
                Creates the loan account in core with the approved terms ({terms}) and releases the
                funds.
              </p>
              <input type="hidden" name="applicationId" value={c.applicationId} />
              <button
                type="submit"
                className="cursor-pointer rounded-sm border border-ink-800 bg-ink-800 px-3 py-1.5 text-[13px] font-bold text-white hover:bg-ink-900"
              >
                Approve and book
              </button>
            </form>
          ) : (
            <p className="mt-3 text-[13px] text-muted">
              A loan operations supervisor approves bookings.
            </p>
          )}
        </>
      ) : (
        canSubmit && (
          <form action={submit} className="mt-3">
            <p className="mb-3 text-[13px] text-muted">
              Booking creates the loan account in core with the approved terms. A second user must
              approve before it runs.
            </p>
            <input type="hidden" name="applicationId" value={c.applicationId} />
            <button
              type="submit"
              disabled={!c.ready}
              title={c.ready ? undefined : 'Complete every checklist item first'}
              className="cursor-pointer rounded-sm border border-ink-800 bg-ink-800 px-3 py-1.5 text-[13px] font-bold text-white hover:bg-ink-900 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Submit booking for checker
            </button>
          </form>
        )
      )}
    </>
  );
}

function Table({
  head,
  rows,
  empty,
  selected,
}: {
  head: string[];
  rows: { id: string; cells: ReactNode[] }[];
  empty: string;
  selected?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13.5px]">
        <thead className="border-b border-border text-[11.5px] font-bold tracking-[.06em] text-muted uppercase">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-4 py-2.5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.id}
              data-selected={r.id === selected || undefined}
              className="border-b border-border-s last:border-0 data-[selected]:bg-lav"
            >
              {r.cells.map((cell, i) => (
                <td key={i} className="px-4 py-3">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={head.length} className="px-4 py-8 text-center text-muted">
                {empty}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
