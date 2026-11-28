import { MigrationInterface, QueryRunner } from 'typeorm';

const TENANT_ID = '00000000-0000-4000-8000-000000000001';
// Frozen copy of SeedStaffPersonas' usernames, never imported from seed.ts (ADR-0008).
const USERNAMES = [
  'branch',
  'officer',
  'approver',
  'ops',
  'opssup',
  'collections',
  'risk',
  'compliance',
  'admin',
];

export class RemoveDemoSeedRows1795872090032 implements MigrationInterface {
  name = 'RemoveDemoSeedRows1795872090032';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "staff_users" WHERE "tenant_id" = $1 AND "username" = ANY($2)`,
      [TENANT_ID, USERNAMES],
    );
    await queryRunner.query(`DELETE FROM "tenants" WHERE "tenant_id" = $1`, [TENANT_ID]);
  }

  // Restoring demo data through a migration is what ADR-0008 R1 forbids.
  public async down(): Promise<void> {}
}
