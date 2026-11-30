import { NestFactory } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { EventsModule } from '../common/events';
import { money } from '../common/money';
import { DecisioningModule, type RuleSetParameters } from '../decisioning';
import { DocumentsModule, DocumentsService } from '../documents';
import { CONSENT_TYPES, IntakeModule, IntakeService, type SubmitApplicationInput } from '../intake';
import { IntegrationHubModule } from '../integration-hub';
import { OffersService, SelfServiceModule } from '../self-service';
import { CASE_ACTIONS, submittedAction, WorkflowModule, type CaseStage } from '../workflow';
import dataSource from './data-source';

const PHASE1_TENANT = '00000000-0000-4000-8000-000000000001';
const PROTOTYPE_PERSONAS: [string, string, string, string, string[]][] = [
  ['branch', 'Grace Lim', 'Branch officer', 'Quezon Avenue branch', ['branch']],
  ['officer', 'Paolo Tan', 'Loan officer / credit analyst', 'Consumer credit', ['officer']],
  ['approver', 'Rina Aquino', 'Approver', 'Authority ₱1,000,000 · grades A–C', ['approver']],
  ['ops', 'Marco Bautista', 'Loan operations', 'Credit administration', ['ops']],
  ['opssup', 'Ella Reyes', 'Loan operations supervisor', 'Booking checker', ['ops', 'opssup']],
  ['collections', 'Jun Ramos', 'Collections', 'Collections team lead', ['collections']],
  ['risk', 'Celia Ortiz', 'Credit risk manager', 'Credit policy', ['risk']],
  ['compliance', 'Diane Yu', 'Compliance / audit', 'Read-only access', ['compliance']],
  ['admin', 'Leo Santiago', 'Tenant administrator', 'Kalinaw Bank IT', ['admin']],
];
// The prototype's monthly add-on rates × 12, as nominal percent a year.
const PL_V1_RATES = [
  ['A', '14.40'],
  ['B', '16.80'],
  ['C', '19.20'],
  ['D', '21.60'],
  ['E', '24.00'],
];

export const PL_RULE_SET_V1: RuleSetParameters = {
  minAge: 21,
  maxAge: 65,
  defaultDelinquencyDays: 90,
  maxDebtToIncome: '0.40',
  maxIncomeMismatch: '0.15',
  approveFrom: 700,
  declineBelow: 600,
};

/**
 * Synthetic demo data for development, demos and tests. Never production (PRD 9.5): migrations
 * carry schema and real reference data only. Safe to run again.
 */
export async function seedDemoData(db: DataSource): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seed is refused in production');
  await db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO "tenants" ("tenant_id", "name") VALUES ($1, 'Kalinaw Bank') ON CONFLICT DO NOTHING`,
      [PHASE1_TENANT],
    );
    for (const [username, displayName, title, unit, roles] of PROTOTYPE_PERSONAS)
      await tx.query(
        `INSERT INTO "staff_users" ("tenant_id", "username", "display_name", "title", "unit", "roles")
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT ("username") DO NOTHING`,
        [PHASE1_TENANT, username, displayName, title, unit, roles],
      );
    await tx.query(
      `UPDATE "staff_users" SET "approval_limit" = 1000000.00, "approval_grades" = '{A,B,C}'
       WHERE "tenant_id" = $1 AND "username" = 'approver'`,
      [PHASE1_TENANT],
    );
    await tx.query(
      `INSERT INTO "loan_products" ("tenant_id", "code", "version", "name", "core_product_code",
         "min_amount", "max_amount", "min_tenor_months", "max_tenor_months", "fee", "auto_approval_limit", "automation")
       VALUES ($1, 'PL', 1, 'Personal loan', 'SIM-PL', 20000.00, 500000.00, 6, 36, 1500.00, 300000.00, 'live')
       ON CONFLICT ("tenant_id", "code", "version") DO NOTHING`,
      [PHASE1_TENANT],
    );
    for (const [grade, rate] of PL_V1_RATES)
      await tx.query(
        `INSERT INTO "loan_product_rates" ("product_id", "grade", "tenant_id", "annual_rate")
         SELECT "id", $2, "tenant_id", $3 FROM "loan_products"
         WHERE "tenant_id" = $1 AND "code" = 'PL' AND "version" = 1
         ON CONFLICT DO NOTHING`,
        [PHASE1_TENANT, grade, rate],
      );
    await tx.query(
      `INSERT INTO "rule_sets" ("tenant_id", "product_code", "version", "parameters")
       VALUES ($1, 'PL', 1, $2) ON CONFLICT DO NOTHING`,
      [PHASE1_TENANT, JSON.stringify(PL_RULE_SET_V1)],
    );
    for (const c of DEMO_CASES) await seedCase(tx, c);
    for (const e of DEMO_ESCALATIONS) await seedEscalation(tx, e);
  });
  await seedDecidedCases(db);
}

const bornYearsAgo = (years: number) => {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
};

const F1_SIGNED = 'F1 signed';
const consents = CONSENT_TYPES.map((type) => ({ type, termsVersion: 'v1' }));

const DECIDED_PERSONAS: [
  label: string,
  customerRef: string,
  stages: CaseStage[],
  input: () => SubmitApplicationInput,
][] = [
  [
    'F1',
    'SYN-F1-PRIME',
    ['offer'],
    () => ({
      productCode: 'PL',
      amount: money('150000.00'),
      tenorMonths: 24,
      declaredMonthlyIncome: money('78000.00'),
      fullName: 'Synthetic Applicant Three',
      birthDate: bornYearsAgo(31),
      disbursementAccountRef: 'SYN-ACCT-F1-0001',
      channel: 'mobile',
      consents,
      cif: 'SYN-F1-PRIME',
    }),
  ],
  [
    'F6',
    'SYN-F6-SANCTIONS',
    ['declined'],
    () => ({
      productCode: 'PL',
      amount: money('50000.00'),
      tenorMonths: 12,
      declaredMonthlyIncome: money('45000.00'),
      fullName: 'Synthetic Applicant Four',
      birthDate: bornYearsAgo(52),
      disbursementAccountRef: 'SYN-ACCT-F6-0001',
      channel: 'web',
      consents,
    }),
  ],
  [
    'F2',
    'SYN-F2-THIN',
    ['review', 'approval'],
    () => ({
      productCode: 'PL',
      amount: money('200000.00'),
      tenorMonths: 36,
      declaredMonthlyIncome: money('56000.00'),
      fullName: 'Synthetic Applicant Two',
      birthDate: bornYearsAgo(27),
      disbursementAccountRef: 'SYN-ACCT-F2-0001',
      channel: 'web',
      consents,
    }),
  ],
  [
    F1_SIGNED,
    'SYN-F1-PRIME',
    ['offer', 'documentation', 'booking'],
    () => ({
      productCode: 'PL',
      amount: money('150000.00'),
      tenorMonths: 24,
      declaredMonthlyIncome: money('78000.00'),
      fullName: 'Synthetic Applicant Eleven',
      birthDate: bornYearsAgo(31),
      disbursementAccountRef: 'SYN-ACCT-F1-0001',
      channel: 'mobile',
      consents,
      cif: 'SYN-F1-PRIME',
    }),
  ],
];

async function seedDecidedCases(db: DataSource) {
  // Raw rows seeded before the decided personas existed.
  await db.query(`DELETE FROM "cases" WHERE "tenant_id" = $1 AND "application_id" = ANY($2)`, [
    PHASE1_TENANT,
    [
      '00000000-0000-4000-8000-00000000c002',
      '00000000-0000-4000-8000-00000000c003',
      '00000000-0000-4000-8000-00000000c004',
    ],
  ]);
  // Not AppModule: its connection is DATABASE_URL, and the caller may seed another database.
  const app = await NestFactory.createApplicationContext(
    {
      module: class DemoSeedModule {},
      imports: [
        TypeOrmModule.forRoot(db.options),
        EventsModule,
        IntakeModule,
        DecisioningModule,
        WorkflowModule,
        IntegrationHubModule,
        SelfServiceModule,
        DocumentsModule,
      ],
    },
    { logger: false },
  );
  try {
    const intake = app.get(IntakeService);
    const waitFor = async (label: string, what: string, check: () => Promise<boolean>) => {
      const deadline = Date.now() + 10_000;
      while (!(await check())) {
        if (Date.now() > deadline) throw new Error(`Demo seed: ${label} never reached ${what}`);
        await new Promise((r) => setTimeout(r, 50));
      }
    };
    const stageOf = async (applicationId: string) => {
      const [row] = (await db.query(
        `SELECT "stage" FROM "cases" WHERE "tenant_id" = $1 AND "application_id" = $2`,
        [PHASE1_TENANT, applicationId],
      )) as { stage: CaseStage }[];
      return row?.stage;
    };
    const waitForStage = (label: string, applicationId: string, stages: CaseStage[]) =>
      waitFor(label, stages.join(' or '), async () => {
        const stage = await stageOf(applicationId);
        return !!stage && stages.includes(stage);
      });

    // Testers move seeded cases on (a deployed demo seeds on every deploy), so a persona from an
    // earlier run only has to have left `submitted`; only this run's personas must reach their stages.
    const ids = new Map<string, string>();
    const created = new Set<string>();
    for (const [label, customerRef, , input] of DECIDED_PERSONAS) {
      const persona = input();
      const [existing] = (await db.query(
        `SELECT "id" FROM "applications" WHERE "tenant_id" = $1 AND "customer_ref" = $2 AND "full_name" = $3 LIMIT 1`,
        [PHASE1_TENANT, customerRef, persona.fullName],
      )) as { id: string }[];
      if (existing) ids.set(label, existing.id);
      else {
        ids.set(label, (await intake.submit(PHASE1_TENANT, customerRef, persona)).id);
        created.add(label);
      }
    }
    for (const [label, , stages] of DECIDED_PERSONAS) {
      const id = ids.get(label)!;
      if (created.has(label)) await waitForStage(label, id, stages);
      else
        await waitFor(label, 'a stage after submitted', async () => {
          const stage = await stageOf(id);
          return !!stage && stage !== 'submitted';
        });
    }

    const elevenId = ids.get(F1_SIGNED)!;
    const elevenStage = await stageOf(elevenId);
    if (elevenStage !== 'offer' && elevenStage !== 'documentation') return;
    const offers = app.get(OffersService);
    const offerOf = () => offers.get(PHASE1_TENANT, 'SYN-F1-PRIME', elevenId);
    await waitFor(F1_SIGNED, 'an offer', async () => !!(await offerOf()));
    if (!(await offerOf())!.acceptedAt) {
      await offers.accept(PHASE1_TENANT, 'SYN-F1-PRIME', elevenId, {
        acknowledged: true,
        disclosureVersion: 'TIL-PH-2026.1',
        channel: 'mobile',
      });
      await waitFor(F1_SIGNED, 'documents sent for signature', async () => {
        const [row] = (await db.query(
          `SELECT 1 FROM "agreements" WHERE "tenant_id" = $1 AND "application_id" = $2 AND "envelope_id" IS NOT NULL`,
          [PHASE1_TENANT, elevenId],
        )) as unknown[];
        return !!row;
      });
    }
    await app.get(DocumentsService).sign(PHASE1_TENANT, 'SYN-F1-PRIME', elevenId);
    await waitForStage(F1_SIGNED, elevenId, ['booking']);
  } finally {
    await app.close();
  }
}

const DISBURSED_PATH: CaseStage[] = [
  'submitted',
  'offer',
  'documentation',
  'booking',
  'pending_checker',
  'disbursed',
];
const DEMO_CASES = [
  [
    'c001',
    'Synthetic Applicant One',
    '150000.00',
    24,
    'mobile',
    '2026-11-25T09:12:00+08:00',
    ['submitted'],
  ],
  [
    'c005',
    'Synthetic Applicant Five',
    '120000.00',
    24,
    'branch',
    '2026-11-23T15:00:00+08:00',
    DISBURSED_PATH,
  ],
] as const;
async function seedCase(
  tx: EntityManager,
  [suffix, name, amount, tenor, channel, submittedAt, stages]: (typeof DEMO_CASES)[number],
) {
  const [row] = (await tx.query(
    `INSERT INTO "cases" ("tenant_id", "application_id", "display_name", "product_code", "product_version",
       "amount", "tenor_months", "channel", "stage", "submitted_at", "offered_amount", "offered_tenor_months")
     VALUES ($1, $2, $3, 'PL', 1, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT ("tenant_id", "application_id") DO NOTHING RETURNING "id"`,
    [
      PHASE1_TENANT,
      `00000000-0000-4000-8000-00000000${suffix}`,
      name,
      amount,
      tenor,
      channel,
      stages.at(-1),
      submittedAt,
      ...((stages as readonly string[]).includes('offer') ? [amount, tenor] : [null, null]),
    ],
  )) as { id: string }[];
  if (!row) return;
  for (const [i, stage] of stages.entries())
    await tx.query(
      `INSERT INTO "case_activity" ("tenant_id", "case_id", "actor", "action", "occurred_at", "stage_before", "stage_after")
       VALUES ($1, $2, 'System', $3, $4::timestamptz + make_interval(mins => $5), $6, $7)`,
      [
        PHASE1_TENANT,
        row.id,
        i === 0 ? submittedAction(channel) : CASE_ACTIONS[stage as keyof typeof CASE_ACTIONS],
        submittedAt,
        i,
        stages[i - 1] ?? null,
        stage,
      ],
    );
}

// Reset on every run, unlike the rows above, so the staff e2e can always review Six.
const DEMO_ESCALATIONS = [
  [
    '6',
    'Synthetic Applicant Six',
    'OFAC SDN (simulated)',
    '94% name match (synthetic)',
    '2026-11-26T07:55:00+08:00',
    null,
  ],
  [
    '7',
    'Synthetic Applicant Seven',
    'UN sanctions list (simulated)',
    '71% name match (synthetic)',
    '2026-11-25T11:20:00+08:00',
    '2026-11-25T13:00:00+08:00',
  ],
] as const;
async function seedEscalation(
  tx: EntityManager,
  [n, name, listName, summary, openedAt, reviewedAt]: (typeof DEMO_ESCALATIONS)[number],
) {
  await tx.query(
    `INSERT INTO "aml_escalations" ("tenant_id", "application_id", "screening_result_id", "display_name",
       "list_type", "matches", "status", "opened_at", "reviewed_by_user_id", "reviewed_by", "reviewed_at")
     SELECT $1, $2, $3, $4, 'sanctions', $5, $6, $7, u."id", u."display_name", $8
     FROM (SELECT 1) one LEFT JOIN "staff_users" u
       ON $8::timestamptz IS NOT NULL AND u."tenant_id" = $1 AND u."username" = 'compliance'
     ON CONFLICT ("tenant_id", "screening_result_id") DO UPDATE SET "status" = EXCLUDED."status",
       "reviewed_by_user_id" = EXCLUDED."reviewed_by_user_id", "reviewed_by" = EXCLUDED."reviewed_by",
       "reviewed_at" = EXCLUDED."reviewed_at"`,
    [
      PHASE1_TENANT,
      `00000000-0000-4000-8000-00000000c00${n}`,
      `00000000-0000-4000-8000-0000000a000${n}`,
      name,
      JSON.stringify([{ listName, summary }]),
      reviewedAt ? 'exported' : 'open',
      openedAt,
      reviewedAt,
    ],
  );
}

if (require.main === module) {
  dataSource
    .initialize()
    .then(seedDemoData)
    .then(() => dataSource.destroy())
    .then(() => console.log('Demo data seeded'))
    .catch((e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
}
