import { MigrationInterface, QueryRunner } from 'typeorm';

const TENANT_ID = '00000000-0000-4000-8000-000000000001';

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

export class SeedStaffPersonas1795860340000 implements MigrationInterface {
  name = 'SeedStaffPersonas1795860340000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [username, displayName, title, unit, roles] of PROTOTYPE_PERSONAS)
      await queryRunner.query(
        `INSERT INTO "staff_users" ("tenant_id", "username", "display_name", "title", "unit", "roles")
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [TENANT_ID, username, displayName, title, unit, roles],
      );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "staff_users" WHERE "tenant_id" = $1 AND "username" = ANY($2)`,
      [TENANT_ID, PROTOTYPE_PERSONAS.map(([username]) => username)],
    );
  }
}
