import { MigrationInterface, QueryRunner } from 'typeorm';

const TENANT_ID = '00000000-0000-4000-8000-000000000001';
const PRODUCT_ID = '00000000-0000-4000-8000-0000000000a1';
const RATES = [
  ['A', '14.40'],
  ['B', '16.80'],
  ['C', '19.20'],
  ['D', '21.60'],
  ['E', '24.00'],
];

export class SeedPersonalLoanProduct1795867630000 implements MigrationInterface {
  name = 'SeedPersonalLoanProduct1795867630000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "loan_products" ("id", "tenant_id", "code", "version", "name", "core_product_code",
         "min_amount", "max_amount", "min_tenor_months", "max_tenor_months", "fee", "auto_approval_limit", "automation")
       VALUES ($1, $2, 'PL', 1, 'Personal loan', 'SIM-PL', 20000.00, 500000.00, 6, 36, 1500.00, 300000.00, 'live')`,
      [PRODUCT_ID, TENANT_ID],
    );
    for (const [grade, rate] of RATES)
      await queryRunner.query(
        `INSERT INTO "loan_product_rates" ("product_id", "grade", "tenant_id", "annual_rate") VALUES ($1, $2, $3, $4)`,
        [PRODUCT_ID, grade, TENANT_ID, rate],
      );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "loan_products" WHERE "id" = $1 AND "tenant_id" = $2`, [
      PRODUCT_ID,
      TENANT_ID,
    ]);
  }
}
