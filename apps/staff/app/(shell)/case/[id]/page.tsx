import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Card } from '@/components/card';
import { PageHeader } from '@/components/page-header';
import { RecommendDialog } from '@/components/recommend-dialog';
import { RepaymentSchedule } from '@/components/repayment-schedule';
import { RequestDocumentsDialog } from '@/components/request-documents-dialog';
import { SimulatedBorrowerCard } from '@/components/simulated-borrower-card';
import { StagePill } from '@/components/stage-pill';
import { authed } from '@/lib/api';
import type { components } from '@/lib/api-types';
import { caseTerms, CHANNELS, peso, pesoCentavos, when } from '@/lib/format';
import { REASONS } from '@/lib/recommendation';
import { getMe, requireRoute } from '@/lib/session';

type Schemas = components['schemas'];
type Case = Schemas['CaseDetailDto'];
type Decision = Schemas['CaseDecisionDto'];
type Documents = Schemas['CaseDocumentsDto'];
type Doc = Schemas['CaseDocumentDto'];
type Analysis = Schemas['StatementAnalysisDto'];
type Booked = Schemas['BookingDetailDto'];

const STAGES = [
  'Submitted',
  'Checks',
  'Review',
  'Approval',
  'Offer',
  'Documentation',
  'Booking',
  'Disbursed',
];
const STAGE_INDEX: Record<Exclude<Case['stage'], 'declined'>, number> = {
  submitted: 0,
  review: 2,
  approval: 3,
  offer: 4,
  documentation: 5,
  booking: 6,
  pending_checker: 6,
  disbursed: 7,
};

const RULES: Record<Schemas['CaseRuleResultDto']['id'], string> = {
  age: 'Applicant age within policy',
  sanctions: 'No sanctions match',
  default: 'No existing default',
  debt_to_income: 'Debt-to-income within limit',
  income_verified: 'Income verified',
  income_mismatch: 'Declared income matches verified',
  bureau_file: 'Bureau file sufficient to score',
  fraud_identity: 'Fraud and identity checks clear',
  auto_approval_limit: 'Within auto-approval limit',
};

const RESULTS: Record<
  Schemas['CaseRuleResultDto']['result'],
  [icon: string, label: string, tone: string]
> = {
  pass: ['✓', 'Passed', 'bg-green-050 text-green-700'],
  fail: ['✕', 'Failed', 'bg-red-050 text-red-700'],
  not_evaluated: ['–', 'Not evaluated', 'bg-slate-100 text-muted'],
};

const CHECKS: Record<Schemas['CaseCheckDto']['category'], string> = {
  'credit-bureau': 'Credit bureau',
  kyc: 'KYC',
  aml: 'AML',
  fraud: 'Fraud',
  'income-verification': 'Income verification',
};

const MODES: Record<NonNullable<Schemas['CaseCheckDto']['providerMode']>, string> = {
  simulated: 'Simulated',
  sandbox: 'Sandbox',
  live: 'Live',
};

const KINDS: Record<Doc['kind'], string> = {
  loan_agreement: 'Loan agreement',
  disclosure_statement: 'Disclosure statement',
  promissory_note: 'Promissory note',
};

const PILL = 'inline-flex rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap';
const OK = 'bg-green-050 text-green-700 shadow-[inset_0_0_0_1px_var(--color-green-100)]';
const STATUSES: Record<Doc['status'], [label: string, tone: string]> = {
  generated: ['Generated', 'bg-slate-100 text-ink-700'],
  sent: ['Sent for signature', 'bg-blue-050 text-blue-700'],
  signed: ['Signed', OK],
};

const GRADES: Record<string, string> = {
  A: 'bg-green-700',
  B: 'bg-[#4f8f63]',
  C: 'bg-gold-600',
  D: 'bg-[#c4602f]',
  E: 'bg-red-700',
};

// The cold-start-v1 score range, as the prototype's scale draws it.
const SCALE = { min: 450, max: 820 };
const onScale = (score: number) =>
  `${Math.min(100, Math.max(0, ((score - SCALE.min) / (SCALE.max - SCALE.min)) * 100))}%`;

// A ratio, not money (design 12); Intl formats the decimal string exactly.
const percent = new Intl.NumberFormat('en-PH', { style: 'percent', maximumFractionDigits: 2 });

const failedKnockouts = (d: Decision) =>
  d.ruleResults.filter((r) => r.kind === 'knockout' && r.result === 'fail').map((r) => RULES[r.id]);

export default async function CaseView({ params }: PageProps<'/case/[id]'>) {
  await requireRoute('apps');
  const [{ id }, { roles }] = await Promise.all([params, getMe()]);
  const api = await authed();
  const path = { params: { path: { id } } };
  const [{ data: c, response }, docs] = await Promise.all([
    api.GET('/v1/cases/{id}', path),
    api.GET('/v1/cases/{id}/documents', path),
  ]);
  if (response.status === 404 || response.status === 400) notFound();
  if (!c) throw new Error(`GET /v1/cases/{id} failed with ${response.status}`);
  if (!docs.data)
    throw new Error(`GET /v1/cases/{id}/documents failed with ${docs.response.status}`);
  const booking =
    c.stage === 'disbursed'
      ? await api.GET('/v1/bookings/{applicationId}', {
          params: { path: { applicationId: c.applicationId } },
        })
      : undefined;
  if (booking && !booking.data && booking.response.status !== 404)
    throw new Error(`GET /v1/bookings/{applicationId} failed with ${booking.response.status}`);
  const booked = booking?.data;
  const d = c.decision;

  return (
    <>
      <PageHeader
        icon="file"
        group={
          <span className="font-semibold tracking-normal text-muted normal-case">
            <Link href="/apps" className="hover:text-gold-700">
              Applications
            </Link>{' '}
            / <span className="font-mono">{c.applicationId}</span>
          </span>
        }
        title={c.displayName}
        description={<Facts c={c} />}
      />
      <Stages stage={c.stage} />
      {d && <Banner d={d} />}
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
        <div className="grid min-w-0 gap-3.5">
          <Card title="Decision summary">
            <Summary c={c} />
          </Card>
          {d && d.ruleResults.length > 0 && <Rules d={d} productCode={c.productCode} />}
          {d && <Checks d={d} />}
          {docs.data.statementAnalysis && <StatementCard a={docs.data.statementAnalysis} />}
        </div>
        <div className="grid min-w-0 gap-3.5">
          <NextAction c={c} officer={roles.includes('officer')} booked={booked} />
          {c.simulatedBorrowerAction &&
            roles.some((r) => r === 'branch' || r === 'officer' || r === 'approver') && (
              <SimulatedBorrowerCard caseId={c.id} action={c.simulatedBorrowerAction} />
            )}
          <DocumentsCard docs={docs.data} />
          <Card title="Activity history">
            <ul>
              {c.activity.toReversed().map((a, i) => (
                <li
                  key={i}
                  className="relative pb-3 pl-[18px] text-[12.5px] before:absolute before:top-1.5 before:left-1 before:size-[7px] before:rounded-full before:bg-ink-700"
                >
                  <b className="text-text-strong">{a.actor}</b> · {a.action}
                  <small className="block text-[11.5px] text-subtle">{when(a.occurredAt)}</small>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}

function NextAction({ c, officer, booked }: { c: Case; officer: boolean; booked?: Booked }) {
  const r = c.recommendation;
  return (
    <Card title="Next action">
      {c.documentRequest ? (
        <p className="rounded-md border border-blue-100 bg-blue-050 px-3 py-2.5 text-[13px] text-blue-700">
          <b>Waiting for the borrower.</b> Requested: Bank statements, 3 months.
        </p>
      ) : c.stage === 'review' && officer ? (
        <>
          <p className="mb-2.5 text-[13px] text-muted">
            Review the evidence, then request more information or send a recommendation to an
            approver.
          </p>
          <div className="flex flex-wrap gap-2">
            <RequestDocumentsDialog caseId={c.id} />
            <RecommendDialog
              caseId={c.id}
              requested={{ amount: c.amount, tenorMonths: c.tenorMonths }}
              ai={c.decision?.recommendedTerms ?? null}
            />
          </div>
        </>
      ) : c.stage === 'approval' && r ? (
        <div className="rounded-md border border-border bg-slate-050 px-3 py-2.5 text-[13px]">
          <b className="text-text-strong">
            {r.recommendedBy} recommends{' '}
            {r.decision === 'decline'
              ? 'decline'
              : `${r.decision === 'counter' ? 'a counter-offer of' : 'approval of'} ${peso(r.amount!)} over ${r.tenorMonths} months`}
          </b>
          {r.override && r.reasonCode && (
            <span className="block">Override reason: {REASONS[r.reasonCode]}</span>
          )}
          <span className="block whitespace-pre-line text-muted">{r.rationale}</span>
        </div>
      ) : c.stage === 'disbursed' && booked?.bookedAt ? (
        <BookedLoan b={booked} />
      ) : (
        <p className="text-[13px] text-muted">No action for your role at this stage.</p>
      )}
    </Card>
  );
}

function BookedLoan({ b }: { b: Booked }) {
  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
        <dt className="text-muted">Core loan account</dt>
        <dd className="font-mono">{b.coreLoanReference}</dd>
        <dt className="text-muted">Disbursed</dt>
        <dd>{pesoCentavos(b.amount)}</dd>
        <dt className="text-muted">Monthly</dt>
        <dd>{b.schedule[0] && pesoCentavos(b.schedule[0].total)}</dd>
        <dt className="text-muted">Paid to</dt>
        <dd className="font-mono">{b.disbursementAccountRef}</dd>
        <dt className="text-muted">Booked</dt>
        <dd>{b.bookedAt && when(b.bookedAt)}</dd>
      </dl>
      <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-sm bg-blue-050 px-2 py-0.5 text-[11px] font-bold text-blue-700">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-blue-700" />
        From core banking at booking · {b.providerMode}
      </p>
      {b.schedule.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-[13px] font-bold text-text-strong hover:text-gold-700">
            Show repayment schedule
          </summary>
          <RepaymentSchedule lines={b.schedule} />
        </details>
      )}
    </>
  );
}

function Facts({ c }: { c: Case }) {
  const t = caseTerms(c);
  return (
    <span className="flex flex-wrap items-center gap-x-[18px] gap-y-1.5 text-[12.5px] text-muted">
      <span>
        <b className="text-text-strong">{c.productName}</b> · {t.offered ? '' : 'Requested '}
        {t.amount} over {t.tenorMonths} months{t.requested && ` · ${t.requested}`}
      </span>
      {c.application?.purpose && <span>Purpose: {c.application.purpose}</span>}
      <span>{CHANNELS[c.channel]}</span>
      <span>Submitted {when(c.submittedAt)}</span>
      {c.application && (
        <span className={c.application.coreCustomerId ? 'font-mono' : undefined}>
          {c.application.coreCustomerId ?? 'New to bank'}
        </span>
      )}
      <span>
        Config {c.productCode} v{c.productVersion}
      </span>
      <StagePill stage={c.stage} />
    </span>
  );
}

function Stages({ stage }: { stage: Case['stage'] }) {
  const steps: [label: string, state: 'done' | 'cur' | 'stop' | 'todo'][] =
    stage === 'declined'
      ? [
          ['Submitted', 'done'],
          ['Checks', 'done'],
          ['Decision', 'done'],
          ['Declined', 'stop'],
        ]
      : STAGES.map((s, i) => [
          s,
          i < STAGE_INDEX[stage] ? 'done' : i === STAGE_INDEX[stage] ? 'cur' : 'todo',
        ]);
  const tone = {
    done: 'bg-slate-200 text-ink-700',
    cur: 'bg-ink-800 text-white',
    stop: 'bg-red-050 text-red-700',
    todo: 'bg-slate-100 text-subtle',
  };
  return (
    <ol aria-label="Stages" className="mb-4 flex gap-1 overflow-x-auto pb-0.5">
      {steps.map(([label, state]) => (
        <li
          key={label}
          aria-current={state === 'cur' || state === 'stop' ? 'step' : undefined}
          className={`min-w-[92px] flex-1 rounded-lg px-2 py-[7px] text-[11px] font-semibold whitespace-nowrap ${tone[state]}`}
        >
          {label}
        </li>
      ))}
    </ol>
  );
}

function Banner({ d }: { d: Decision }) {
  const knockouts = failedKnockouts(d);
  const [tone, lead, rest] =
    d.outcome === 'approved'
      ? [
          'border-green-100 bg-green-050 text-green-700',
          'Auto-approved.',
          `Score ${d.score} (${d.grade}) in the auto-approve band, all policy rules passed.`,
        ]
      : d.outcome === 'referred'
        ? [
            'border-border bg-slate-050 text-text-strong',
            'Referred to human review.',
            d.triggers.map((t) => t.detail).join('; '),
          ]
        : [
            'border-red-100 bg-red-050 text-red-700',
            'Auto-declined.',
            knockouts.length
              ? `${knockouts.join(', ')} failed. Borrower sees a plain-language decline without scores.`
              : `Score ${d.score} (${d.grade}) is below the referral band.`,
          ];
  return (
    <p className={`mb-3.5 rounded-md border px-4 py-[13px] text-[13.5px] ${tone}`}>
      <b>{lead}</b> <span className="text-text">{rest}</span>
    </p>
  );
}

function Summary({ c }: { c: Case }) {
  const d = c.decision;
  if (!d)
    return (
      <p className="text-muted">
        Not decided yet. The decision runs when the application is submitted.
      </p>
    );
  if (d.score === null)
    return (
      <p className="text-muted">
        {failedKnockouts(d).length
          ? 'Not scored: a policy knockout ended the pipeline before scoring.'
          : `Not scored. ${d.triggers.map((t) => t.detail).join('; ')}`}
      </p>
    );
  const t = d.recommendedTerms;
  return (
    <>
      <div className="flex flex-wrap items-center gap-3.5">
        <span className="text-[34px] leading-none font-extrabold text-text-strong tabular-nums">
          {d.score}
        </span>
        <span
          className={`inline-grid size-[30px] place-items-center rounded-lg text-[14px] font-extrabold text-white ${GRADES[d.grade ?? ''] ?? 'bg-slate-500'}`}
        >
          {d.grade}
        </span>
        {d.bands && (
          <ScoreScale
            score={d.score}
            bands={d.bands}
            ruleSet={`${c.productCode} v${d.ruleSetVersion}`}
          />
        )}
        <dl className="ml-auto grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-[12.5px]">
          <dt className="text-muted">Prob. of default</dt>
          <dd>{d.probabilityOfDefault && percent.format(d.probabilityOfDefault as `${number}`)}</dd>
          <dt className="text-muted">Model</dt>
          <dd className="font-mono">{d.modelVersion}</dd>
          <dt className="text-muted">Rule set</dt>
          <dd className="font-mono">
            {c.productCode} v{d.ruleSetVersion}
          </dd>
        </dl>
      </div>
      <p className="mt-[18px] mb-2 text-[11px] font-bold tracking-[.08em] text-muted uppercase">
        Top reasons
      </p>
      {d.scoreReasons.map((r) => (
        <span
          key={r.code}
          className={`mr-1 mb-1 inline-block rounded-xs border px-[7px] py-px text-[12px] ${
            r.direction === 'positive'
              ? 'border-green-100 bg-green-050 text-green-700'
              : 'border-red-100 bg-red-050 text-red-700'
          }`}
        >
          {r.direction === 'positive' ? '+' : '−'} {r.staffText}
        </span>
      ))}
      {t && (
        <p className="mt-3 rounded-[12px] border border-border bg-slate-050 px-3 py-[9px] text-[12.5px] text-ink-700">
          Recommended:{' '}
          <b className="text-text-strong">
            {peso(t.amount)} over {t.tenorMonths} months at {t.annualRate}% a year
          </b>
        </p>
      )}
    </>
  );
}

function ScoreScale({
  score,
  bands: { declineBelow, approveFrom },
  ruleSet,
}: {
  score: number;
  bands: Schemas['CaseBandsDto'];
  ruleSet: string;
}) {
  const [d, a] = [onScale(declineBelow), onScale(approveFrom)];
  return (
    <div className="min-w-[140px] flex-1">
      <div
        role="img"
        aria-label={`Score ${score} on the rule set's bands`}
        className="relative mt-1.5 mb-0.5 h-2.5 rounded-full"
        style={{
          background: `linear-gradient(90deg, var(--color-red-100) 0 ${d}, var(--color-gold-100) ${d} ${a}, var(--color-green-100) ${a} 100%)`,
        }}
      >
        <i
          className="absolute -top-1 h-[18px] w-[3px] rounded-[2px] bg-ink-800"
          style={{ left: onScale(score) }}
        />
      </div>
      <small className="text-[11.5px] text-muted">
        Bands from rule set {ruleSet}: decline below {declineBelow}
        {approveFrom > declineBelow && ` · refer ${declineBelow}–${approveFrom - 1}`} · approve{' '}
        {approveFrom}+
      </small>
    </div>
  );
}

function Rules({ d, productCode }: { d: Decision; productCode: string }) {
  return (
    <Card title="Policy rule results" tag={`Rule set ${productCode} v${d.ruleSetVersion}`}>
      <ul>
        {d.ruleResults.map((r) => {
          const [icon, label, tone] = RESULTS[r.result];
          return (
            <li
              key={r.id}
              className="flex items-center gap-2.5 border-t border-border-s py-2 text-[13px] first:border-0"
            >
              <span
                aria-hidden="true"
                className={`grid size-5 flex-none place-items-center rounded-full text-[11px] font-extrabold ${tone}`}
              >
                {icon}
              </span>
              <span className="sr-only">{label}:</span>
              {RULES[r.id]}
              <span className="ml-auto text-right font-mono text-[12px] font-semibold text-muted">
                {r.value}
              </span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Checks({ d }: { d: Decision }) {
  return (
    <Card title="Checks" flush>
      <table className="w-full text-left text-[13.5px]">
        <thead className="border-b border-border text-[11.5px] font-bold tracking-[.06em] text-muted uppercase">
          <tr>
            {['Check', 'Mode', 'Result'].map((h) => (
              <th key={h} className="px-4 py-2.5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {d.checks.map((k) => (
            <tr key={k.category} className="border-b border-border-s last:border-0">
              <td className="px-4 py-3">{CHECKS[k.category]}</td>
              <td className="px-4 py-3">{k.providerMode && <ModeBadge mode={k.providerMode} />}</td>
              <td className="px-4 py-3">{k.result ?? `Unavailable (${k.unavailableReason})`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function ModeBadge({ mode }: { mode: keyof typeof MODES }) {
  return (
    <span
      className={`${PILL} ${
        mode === 'live'
          ? 'text-muted'
          : 'bg-gold-050 text-gold-700 shadow-[inset_0_0_0_1px_var(--color-gold-200)]'
      }`}
    >
      {MODES[mode]}
    </span>
  );
}

const sumMoney = (amounts: string[]) => {
  const centavos = (a: string) => {
    const [whole, cents = ''] = a.split('.');
    return BigInt(whole + cents.padEnd(2, '0'));
  };
  const c = amounts.reduce((t, a) => t + centavos(a), BigInt(0));
  return `${c / BigInt(100)}.${String(c % BigInt(100)).padStart(2, '0')}`;
};

function StatementCard({ a }: { a: Analysis }) {
  const rows: [string, string][] =
    a.outcome === 'analysed'
      ? [
          [
            'Salary credits',
            `${peso(a.averageMonthlySalaryCredit!)} monthly, ${a.monthsWithSalaryCredit} of ${a.monthsCovered} months`,
          ],
          [
            'Recurring obligations',
            `${peso(sumMoney(a.recurringObligations!.map((o) => o.monthlyAmount)))} monthly`,
          ],
          ['Average daily balance', peso(a.averageDailyBalance!)],
          ['Returned items', String(a.returnedItems)],
        ]
      : [];
  return (
    <Card title="Bank statement analysis">
      {a.providerMode && a.providerMode !== 'live' && (
        <div className="mb-2">
          <ModeBadge mode={a.providerMode} />
        </div>
      )}
      {a.outcome === 'analysed' ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd className="text-text-strong">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-[13px] text-muted">
          {a.outcome === 'unavailable'
            ? 'Analysis unavailable'
            : 'The provider could not analyse these statements.'}
        </p>
      )}
    </Card>
  );
}

function DocumentsCard({ docs: { documents, certificate, uploads } }: { docs: Documents }) {
  return (
    <Card title="Documents">
      {documents.length === 0 && uploads.length === 0 ? (
        <p className="text-muted">No documents yet.</p>
      ) : (
        <>
          <ul>
            {uploads.map((u) => (
              <li
                key={u.id}
                className="flex items-center gap-2.5 border-t border-border-s py-2 text-[13px] first:border-0"
              >
                <span
                  aria-hidden="true"
                  className="grid h-8 w-7 flex-none place-items-center rounded-[5px] bg-lav font-mono text-[9px] font-bold text-ink-700"
                >
                  {u.contentType === 'application/pdf' ? 'PDF' : 'IMG'}
                </span>
                <div className="min-w-0 flex-1">
                  Bank statement
                  <small className="block font-mono text-[11.5px] break-all text-subtle">
                    {u.name}
                  </small>
                </div>
                <span className={`${PILL} bg-blue-050 text-blue-700`}>Received</span>
              </li>
            ))}
          </ul>
          <ul>
            {documents.map((d) => {
              const [label, tone] =
                d.status === 'signed' && d.kind === 'disclosure_statement'
                  ? ['Acknowledged', OK]
                  : STATUSES[d.status];
              return (
                <li
                  key={d.id}
                  className="flex items-center gap-2.5 border-t border-border-s py-2 text-[13px] first:border-0"
                >
                  <span
                    aria-hidden="true"
                    className="grid h-8 w-7 flex-none place-items-center rounded-[5px] bg-lav font-mono text-[9px] font-bold text-ink-700"
                  >
                    HTML
                  </span>
                  <div className="min-w-0 flex-1">
                    {KINDS[d.kind]}
                    <small className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-subtle">
                      <span className="font-mono">{d.name}</span>
                      <span className="font-mono">{d.sha256.slice(0, 12)}</span>
                      {d.verified ? (
                        <span className="font-bold text-green-700">
                          <span aria-hidden="true">✓</span>
                          <span className="sr-only">Hash verified</span>
                        </span>
                      ) : (
                        <span className={`${PILL} bg-red-050 text-red-700`}>Hash mismatch</span>
                      )}
                    </small>
                  </div>
                  <div className="flex flex-none flex-col items-end gap-1">
                    <span className={`${PILL} ${tone}`}>{label}</span>
                    <ModeBadge mode={d.providerMode} />
                  </div>
                </li>
              );
            })}
          </ul>
          {certificate && (
            <p className="mt-2 border-t border-border-s pt-2.5 text-[12px] text-muted">
              Signed {when(certificate.signedAt)} · Envelope{' '}
              <span className="font-mono break-all">{certificate.envelopeId}</span>
            </p>
          )}
        </>
      )}
    </Card>
  );
}
