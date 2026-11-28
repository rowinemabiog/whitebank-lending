import { revalidatePath } from 'next/cache';
import { PageHeader } from '@/components/page-header';
import { authed } from '@/lib/api';
import type { components } from '@/lib/api-types';
import { requireRoute } from '@/lib/session';

type Status = components['schemas']['AmlEscalationDto']['status'];

const STATUS: Record<Status, [label: string, tone: string]> = {
  open: ['Open', 'bg-red-050 text-red-700'],
  exported: [
    'Exported to AML system (simulated)',
    'bg-green-050 text-green-700 shadow-[inset_0_0_0_1px_var(--color-green-100)]',
  ],
};

const when = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

async function review(formData: FormData) {
  'use server';
  const id = String(formData.get('id'));
  const { response } = await (
    await authed()
  ).POST('/v1/compliance/aml-escalations/{id}/review', { params: { path: { id } } });
  if (!response.ok && response.status !== 404 && response.status !== 409)
    throw new Error(`POST review failed with ${response.status}`);
  revalidatePath('/aml');
}

export default async function AmlEscalations() {
  const item = await requireRoute('aml');
  const { data, response } = await (await authed()).GET('/v1/compliance/aml-escalations');
  if (!data) throw new Error(`GET /v1/compliance/aml-escalations failed with ${response.status}`);

  return (
    <>
      <PageHeader
        icon="aml"
        group={item.group}
        title={item.label}
        description="Screening matches escalated from cases. Export to the bank’s AML system after review."
      />
      <div className="overflow-x-auto rounded-md border border-border bg-card shadow-card">
        <table className="w-full text-left text-[13.5px]">
          <thead className="border-b border-border text-[11.5px] font-bold tracking-[.06em] text-muted uppercase">
            <tr>
              {['Name', 'Application', 'Match', 'Status', 'Reviewed', ''].map((h) => (
                <th key={h} className="px-4 py-2.5">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((e) => {
              const [label, tone] = STATUS[e.status];
              return (
                <tr key={e.id} className="border-b border-border-s last:border-0">
                  <td className="px-4 py-3">
                    <b className="text-text-strong">{e.displayName}</b>
                  </td>
                  <td className="px-4 py-3 font-mono text-muted">{e.applicationId}</td>
                  <td className="px-4 py-3">
                    {e.matches.map((m, i) => (
                      <span key={i} className="block">
                        {m.listName} · {m.summary}
                      </span>
                    ))}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap ${tone}`}
                    >
                      {label}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {e.reviewedAt && (
                      <>
                        {e.reviewedBy}
                        <small className="block text-muted">
                          {when.format(new Date(e.reviewedAt))}
                        </small>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {e.status === 'open' && (
                      <form action={review}>
                        <input type="hidden" name="id" value={e.id} />
                        <button
                          type="submit"
                          className="cursor-pointer rounded-sm border border-ink-800 bg-ink-800 px-3 py-1.5 text-[13px] font-bold whitespace-nowrap text-white hover:bg-ink-900"
                        >
                          Mark reviewed and export
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
            {data.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  No AML escalations
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
