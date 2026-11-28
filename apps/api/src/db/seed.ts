import type { DataSource } from 'typeorm';
import dataSource from './data-source';

const PHASE1_TENANT = '00000000-0000-4000-8000-000000000001';
// The prototype's monthly add-on rates × 12, as nominal percent a year.
const PL_V1_RATES = [
  ['A', '14.40'],
  ['B', '16.80'],
  ['C', '19.20'],
  ['D', '21.60'],
  ['E', '24.00'],
];

/**
 * Synthetic demo data for development, demos and tests. Never production (PRD 9.5): migrations
 * carry schema and real reference data only. Safe to run again.
 */
export async function seedDemoData(db: DataSource): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo seed is refused in production');
  await db.transaction(async (tx) => {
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
  });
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
