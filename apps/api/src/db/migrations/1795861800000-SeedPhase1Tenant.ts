import { MigrationInterface, QueryRunner } from 'typeorm';

const TENANT_ID = '00000000-0000-4000-8000-000000000001';

export class SeedPhase1Tenant1795861800000 implements MigrationInterface {
  name = 'SeedPhase1Tenant1795861800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`INSERT INTO "tenants" ("tenant_id", "name") VALUES ($1, $2)`, [
      TENANT_ID,
      'Kalinaw Bank',
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "tenants" WHERE "tenant_id" = $1`, [TENANT_ID]);
  }
}
