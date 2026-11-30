import Link from 'next/link';
import { PageHeader } from '@/components/page-header';
import { StagePill } from '@/components/stage-pill';
import { Tabs } from '@/components/tabs';
import { authed } from '@/lib/api';
import { caseTerms, CHANNELS, when } from '@/lib/format';
import { findRoute } from '@/lib/nav';
import { getMe, requireRoute } from '@/lib/session';

type Status = 'open' | 'closed' | 'all';

const TABS: [Status, string][] = [
  ['open', 'In progress'],
  ['closed', 'Closed'],
  ['all', 'All'],
];

export default async function AllApplications({ searchParams }: PageProps<'/apps'>) {
  const item = await requireRoute('apps');
  const { roles } = await getMe();
  const requested = (await searchParams).status;
  const status = TABS.find(([s]) => s === requested)?.[0] ?? 'open';
  const { data, response } = await (
    await authed()
  ).GET('/v1/cases', {
    params: { query: { status } },
  });
  if (!data) throw new Error(`GET /v1/cases failed with ${response.status}`);

  return (
    <>
      <PageHeader
        icon="apps"
        group={item.group}
        title={item.label}
        description="Applications from the WhiteBank apps, branches and email or file intake. All channels use the same decision pipeline."
        action={
          findRoute('new-app')!.roles.some((r) => roles.includes(r)) && (
            <Link
              href="/new-app"
              className="inline-block rounded-sm border border-ink-800 bg-ink-800 px-3 py-1.5 text-[13px] font-bold text-white hover:bg-ink-900"
            >
              New assisted application
            </Link>
          )
        }
      />
      <Tabs
        tabs={TABS.map(([s, label]) => [`/apps?status=${s}`, label])}
        current={`/apps?status=${status}`}
      />
      <div className="overflow-x-auto rounded-md border border-border bg-card shadow-card">
        <table className="w-full text-left text-[13.5px]">
          <thead className="border-b border-border text-[11.5px] font-bold tracking-[.06em] text-muted uppercase">
            <tr>
              {['Applicant', 'Product', 'Amount', 'Stage', 'Submitted'].map((h) => (
                <th key={h} className="px-4 py-2.5">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((c) => {
              const t = caseTerms(c);
              return (
                <tr key={c.id} className="border-b border-border-s last:border-0">
                  <td className="px-4 py-3">
                    <Link
                      href={`/case/${c.id}`}
                      className="block font-bold text-text-strong hover:text-gold-700"
                    >
                      {c.displayName}
                    </Link>
                    <small className="font-mono text-muted">{c.applicationId}</small>
                  </td>
                  <td className="px-4 py-3">
                    {c.productName}
                    <small className="block text-muted">{CHANNELS[c.channel]}</small>
                  </td>
                  <td className="px-4 py-3">
                    <b className="block text-text-strong tabular-nums">{t.amount}</b>
                    <small className="text-muted">
                      {t.offered ? '' : 'Requested · '}
                      {t.tenorMonths} months{t.requested && ` · ${t.requested}`}
                    </small>
                  </td>
                  <td className="px-4 py-3">
                    <StagePill stage={c.stage} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{when(c.submittedAt)}</td>
                </tr>
              );
            })}
            {data.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted">
                  No applications
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
