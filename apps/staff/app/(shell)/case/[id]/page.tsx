import Link from 'next/link';
import { revalidatePath } from 'next/cache';
import { notFound, redirect } from 'next/navigation';
import { Card } from '@/components/card';
import { PageHeader } from '@/components/page-header';
import { StagePill } from '@/components/stage-pill';
import { authed } from '@/lib/api';
import type { components } from '@/lib/api-types';
import { CHANNELS, peso, when } from '@/lib/format';
import { getMe, requireRoute } from '@/lib/session';

type Schemas = components['schemas'];
type Case = Schemas['CaseDetailDto'];
type Decision = Schemas['CaseDecisionDto'];
type Documents = Schemas['CaseDocumentsDto'];
type Doc = Schemas['CaseDocumentDto'];
type Recommendation = Schemas['CaseRecommendationDto'];
type ReasonCode = NonNullable<Recommendation['reasonCode']>;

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

// A ratio, not money (design 12); Intl formats the decimal string exactly.
const percent = new Intl.NumberFormat('en-PH', { style: 'percent', maximumFractionDigits: 2 });

const REASONS: Record<ReasonCode, string> = {
  VERIFIED_INCOME: 'Verified income supports a higher amount',
  DEPOSIT_RELATIONSHIP: 'Strong deposit relationship with the bank',
  ADDITIONAL_DOCUMENTS: 'Additional documents reduce risk',
  COLLATERAL_OR_GUARANTOR: 'Collateral or guarantor offered',
  POLICY_EXCEPTION: 'Policy exception approved by credit policy',
  HIGHER_RISK: 'Risk higher than score suggests',
};

const DECISIONS: Record<Recommendation['decision'], string> = {
  counter: 'Counter-offer',
  approve: 'Approve as requested',
  decline: 'Decline',
};

const RECOMMEND_ERRORS = {
  reason: 'This differs from the AI recommendation. Choose a reason code.',
  limits: "Amount or tenor is outside the product's limits.",
  invalid: 'Check the recommendation and try again.',
  stale: 'This case is no longer in review.',
};

async function recommend(formData: FormData) {
  'use server';
  const field = (name: string) => String(formData.get(name) ?? '');
  const id = field('id');
  const decision = field('decision') as Recommendation['decision'];
  const reasonCode = field('reasonCode') as ReasonCode | '';
  const terms =
    decision === 'decline'
      ? {}
      : decision === 'approve'
        ? { amount: field('requestedAmount'), tenorMonths: Number(field('requestedTenor')) }
        : { amount: `${field('amount')}.00`, tenorMonths: Number(field('tenorMonths')) };
  const { response, error } = await (
    await authed()
  ).POST('/v1/cases/{id}/recommendation', {
    params: { path: { id } },
    body: {
      decision,
      ...terms,
      ...(reasonCode && { reasonCode }),
      rationale: field('rationale'),
    },
  });
  const detail = String((error as { detail?: unknown } | undefined)?.detail ?? '');
  const code: keyof typeof RECOMMEND_ERRORS | null = response.ok
    ? null
    : response.status === 404 || response.status === 409
      ? 'stale'
      : response.status === 422 && detail.startsWith('This differs')
        ? 'reason'
        : response.status === 422 && detail.startsWith('Outside the product')
          ? 'limits'
          : response.status === 400 || response.status === 422
            ? 'invalid'
            : null;
  if (!response.ok && !code) throw new Error(`POST recommendation failed with ${response.status}`);
  revalidatePath(`/case/${id}`);
  redirect(`/case/${encodeURIComponent(id)}${code ? `?error=${code}` : ''}`);
}

const failedKnockouts = (d: Decision) =>
  d.ruleResults.filter((r) => r.kind === 'knockout' && r.result === 'fail').map((r) => RULES[r.id]);

export default async function CaseView({ params, searchParams }: PageProps<'/case/[id]'>) {
  await requireRoute('apps');
  const [{ id }, { error }, { roles }] = await Promise.all([params, searchParams, getMe()]);
  const alert = Object.hasOwn(RECOMMEND_ERRORS, String(error))
    ? RECOMMEND_ERRORS[String(error) as keyof typeof RECOMMEND_ERRORS]
    : undefined;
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
      {alert && (
        <p
          role="alert"
          className="mb-3.5 rounded-md border border-red-700 bg-red-050 px-4 py-3 text-[13px] text-red-700"
        >
          {alert}
        </p>
      )}
      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]">
        <div className="grid min-w-0 gap-3.5">
          {c.stage === 'review' && roles.includes('officer') && <RecommendForm c={c} />}
          {c.stage === 'approval' && c.recommendation && (
            <RecommendationCard r={c.recommendation} />
          )}
          <Card title="Decision summary">
            <Summary c={c} />
          </Card>
          {d && d.ruleResults.length > 0 && <Rules d={d} productCode={c.productCode} />}
          {d && <Checks d={d} />}
        </div>
        <div className="grid min-w-0 gap-3.5">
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

const FIELD =
  'w-full rounded-sm border border-border bg-card px-2.5 py-1.5 text-[13px] text-text-strong';
const LABEL = 'grid gap-1 text-[12px] font-semibold text-muted';

function RecommendForm({ c }: { c: Case }) {
  const ai = c.decision?.recommendedTerms;
  return (
    <Card title="Recommend a decision">
      <p className="mb-3 text-[13px] text-ink-700">
        {ai
          ? `AI recommendation: approve ${peso(ai.amount)} over ${ai.tenorMonths} months. A different recommendation needs a reason code.`
          : 'No AI terms: any approval or counter-offer needs a reason code.'}
      </p>
      <form action={recommend} className="grid gap-3">
        <input type="hidden" name="id" value={c.id} />
        <input type="hidden" name="requestedAmount" value={c.amount} />
        <input type="hidden" name="requestedTenor" value={c.tenorMonths} />
        <div className={LABEL}>
          <label htmlFor="rec-decision">Recommendation</label>
          <select id="rec-decision" name="decision" className={FIELD} defaultValue="counter">
            {Object.entries(DECISIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className={LABEL}>
            Amount (₱)
            <input
              name="amount"
              type="number"
              step={1}
              min={0}
              defaultValue={(ai?.amount ?? c.amount).split('.')[0]}
              className={FIELD}
            />
          </label>
          <label className={LABEL}>
            Tenor (months)
            <input
              name="tenorMonths"
              type="number"
              min={1}
              defaultValue={c.tenorMonths}
              className={FIELD}
            />
          </label>
        </div>
        <div className={LABEL}>
          <label htmlFor="rec-reason">
            Reason code (required when different from the AI recommendation)
          </label>
          <select id="rec-reason" name="reasonCode" className={FIELD} defaultValue="">
            <option value="">Select a reason</option>
            {Object.entries(REASONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <label className={LABEL}>
          Rationale
          <textarea name="rationale" required maxLength={2000} rows={3} className={FIELD} />
        </label>
        <div>
          <button
            type="submit"
            className="cursor-pointer rounded-sm border border-ink-800 bg-ink-800 px-3 py-1.5 text-[13px] font-bold text-white hover:bg-ink-900"
          >
            Send to approver
          </button>
        </div>
      </form>
    </Card>
  );
}

function RecommendationCard({ r }: { r: Recommendation }) {
  return (
    <Card title="Recommendation" tag="Waiting for approver">
      <p className="text-[13.5px] text-text-strong">
        <b>{DECISIONS[r.decision]}</b>
        {r.amount && ` · ${peso(r.amount)} over ${r.tenorMonths} months`}
      </p>
      <p className="mt-1 text-[12.5px] text-muted">
        {r.override ? `Override: ${REASONS[r.reasonCode!]}` : 'Matches the AI recommendation'}
      </p>
      <p className="mt-3 text-[13px] whitespace-pre-line">{r.rationale}</p>
      <small className="mt-2 block text-[11.5px] text-subtle">
        by {r.recommendedBy} · {when(r.recommendedAt)}
      </small>
    </Card>
  );
}

function Facts({ c }: { c: Case }) {
  return (
    <span className="flex flex-wrap items-center gap-x-[18px] gap-y-1.5 text-[12.5px] text-muted">
      <span>
        <b className="text-text-strong">{c.productName}</b> · {peso(c.amount)} over {c.tenorMonths}{' '}
        months
      </span>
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

function DocumentsCard({ docs: { documents, certificate } }: { docs: Documents }) {
  return (
    <Card title="Documents">
      {documents.length === 0 ? (
        <p className="text-muted">No documents yet.</p>
      ) : (
        <>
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
