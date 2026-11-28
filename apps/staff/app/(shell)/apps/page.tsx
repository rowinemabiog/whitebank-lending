import { PageHeader } from '@/components/page-header';
import { StagePill } from '@/components/stage-pill';
import { Tabs } from '@/components/tabs';
import { authed } from '@/lib/api';
import type { components } from '@/lib/api-types';
import { requireRoute } from '@/lib/session';

type Channel = components['schemas']['CaseDto']['channel'];
type Status = 'open' | 'closed' | 'all';

const TABS: [Status, string][] = [
  ['open', 'In progress'],
  ['closed', 'Closed'],
  ['all', 'All'],
];

const CHANNELS: Record<Channel, string> = {
  mobile: 'Mobile app',
  web: 'Web app',
  branch: 'Branch',
  email_file: 'Email or file',
};

// Formats the decimal string itself, so money never becomes a JS number (ADR-0003 R2).
const peso = new Intl.NumberFormat('en-PH', {
  style: 'currency',
  currency: 'PHP',
  maximumFractionDigits: 0,
});
const when = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export default async function AllApplications({ searchParams }: PageProps<'/apps'>) {
  const item = await requireRoute('apps');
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
            {data.map((c) => (
              <tr key={c.id} className="border-b border-border-s last:border-0">
                <td className="px-4 py-3">
                  <b className="block text-text-strong">{c.displayName}</b>
                  <small className="font-mono text-muted">{c.applicationId}</small>
                </td>
                <td className="px-4 py-3">
                  {c.productName}
                  <small className="block text-muted">{CHANNELS[c.channel]}</small>
                </td>
                <td className="px-4 py-3">
                  <b className="block text-text-strong tabular-nums">
                    {peso.format(c.amount as `${number}`)}
                  </b>
                  <small className="text-muted">{c.tenorMonths} months</small>
                </td>
                <td className="px-4 py-3">
                  <StagePill stage={c.stage} />
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {when.format(new Date(c.submittedAt))}
                </td>
              </tr>
            ))}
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
